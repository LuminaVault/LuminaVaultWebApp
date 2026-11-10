<script lang="ts">
	/**
	 * "See all" for commitments: open, done and dropped, one list at a time.
	 *
	 * Open ones can be marked done or dropped; closed ones can be reopened.
	 * Reopening one whose twin is already open is a 409 on the server, which
	 * `CommitmentList` turns into its own toast rather than "try again".
	 */
	import { untrack } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { formatDue, type CommitmentState } from '#lib/brief/brief.js';
	import type { CommitmentList } from '#lib/brief/brief-state.svelte.js';

	interface Props {
		list: CommitmentList;
		open: boolean;
		locale?: string;
	}

	let { list, open = $bindable(), locale }: Props = $props();

	const FILTERS: { id: CommitmentState; label: string; empty: string }[] = [
		{
			id: 'open',
			label: 'Open',
			empty: 'Nothing open. Promises you make in your notes land here.'
		},
		{ id: 'done', label: 'Done', empty: 'Nothing marked done yet.' },
		{ id: 'dropped', label: 'Dropped', empty: 'Nothing dropped.' }
	];

	const current = $derived(FILTERS.find((filter) => filter.id === list.filter) ?? FILTERS[0]);

	// Each opening starts on the open list, fresh from the server.
	$effect(() => {
		if (open) untrack(() => void list.show('open'));
	});
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>Commitments</Dialog.Title>
			<Dialog.Description>
				What you said you'd do, picked up from your notes. Each one shows in at most three briefs.
			</Dialog.Description>
		</Dialog.Header>

		<div class="flex gap-2" role="group" aria-label="Show commitments">
			{#each FILTERS as filter (filter.id)}
				<button
					type="button"
					aria-pressed={list.filter === filter.id}
					class="focus-visible:ring-ring/50 h-7 rounded-full border px-3 text-xs font-semibold transition-colors outline-none focus-visible:ring-3 {list.filter ===
					filter.id
						? 'border-primary bg-primary/15 text-primary'
						: 'border-border text-muted-foreground hover:border-primary/40'}"
					onclick={() => void list.show(filter.id)}
				>
					{filter.label}
				</button>
			{/each}
		</div>

		{#if list.status === 'loading'}
			<p class="text-muted-foreground text-sm">Loading…</p>
		{:else if list.status === 'failed'}
			<div class="flex items-center gap-3">
				<p class="text-muted-foreground text-sm">Couldn't load commitments.</p>
				<Button variant="outline" size="sm" onclick={() => void list.show(list.filter)}>
					Try again
				</Button>
			</div>
		{:else}
			<ul class="flex flex-col gap-2" aria-label="{current.label} commitments">
				{#each list.items as item (item.id)}
					{@const due = formatDue(item.dueAt, locale)}
					<li
						class="border-border/70 bg-card/40 flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
					>
						<div class="flex min-w-0 flex-col gap-0.5">
							<p class="text-sm">{item.text}</p>
							{#if due}
								<p class="text-muted-foreground text-xs">{due}</p>
							{/if}
						</div>
						<div class="flex shrink-0 items-center gap-1.5" role="group" aria-label={item.text}>
							{#if list.filter === 'open'}
								<Button size="sm" onclick={() => void list.move(item.id, 'done')}>Done</Button>
								<Button
									size="sm"
									variant="outline"
									onclick={() => void list.move(item.id, 'dropped')}
								>
									Drop
								</Button>
							{:else}
								<Button size="sm" variant="outline" onclick={() => void list.move(item.id, 'open')}>
									Reopen
								</Button>
							{/if}
						</div>
					</li>
				{:else}
					<li class="text-muted-foreground border-border/70 rounded-lg border p-3 text-sm">
						{current.empty}
					</li>
				{/each}
			</ul>
		{/if}
	</Dialog.Content>
</Dialog.Root>
