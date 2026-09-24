<script lang="ts">
	// Detail drawer for a clicked graph node. Memory nodes fetch and render
	// their full body; every other kind lives in the vault, so we say so.
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Sheet, SheetContent, SheetHeader, SheetTitle } from '#lib/components/ui/sheet/index.js';
	import { cardErrorMessage, cardValue, isCardLoading } from '#lib/dashboard/card-state.js';
	import type { BrainGraphViewModel } from '#lib/brain/brain-view-model.svelte.js';

	let { vm }: { vm: BrainGraphViewModel } = $props();

	function fmtDate(iso?: string): string {
		return iso ? new Date(iso).toLocaleDateString() : '';
	}
</script>

<Sheet bind:open={vm.detailOpen}>
	<SheetContent side="right" class="brain-sheet">
		{#if vm.detailNode}
			<SheetHeader>
				<span class="brain-kind"
					>{vm.detailNode.kind === 'wikiPage' ? 'Source' : vm.detailNode.kind}</span
				>
				<SheetTitle>{vm.detailNode.title}</SheetTitle>
				<p class="brain-date">{fmtDate(vm.detailNode.createdAt)}</p>
			</SheetHeader>

			{#if vm.detailNode.tags?.length}
				<div class="brain-tags">
					{#each vm.detailNode.tags as tag (tag)}<span class="brain-tag">{tag}</span>{/each}
				</div>
			{/if}

			{#if vm.detailNode.kind === 'memory'}
				{#if vm.detail && isCardLoading(vm.detail)}
					<p class="brain-muted">Loading memory…</p>
				{:else if vm.detail && cardErrorMessage(vm.detail)}
					<p class="brain-err" role="alert">{cardErrorMessage(vm.detail)}</p>
				{:else if vm.detail && cardValue(vm.detail)}
					<div class="brain-content">
						<MarkdownContent source={cardValue(vm.detail)?.content ?? ''} />
					</div>
				{/if}
			{:else}
				<p class="brain-muted">Source pages open in the vault.</p>
			{/if}
		{/if}
	</SheetContent>
</Sheet>

<style>
	.brain-kind {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--lv-primary);
	}
	.brain-date {
		font-size: 0.8rem;
		color: var(--lv-text-secondary);
	}
	.brain-tags {
		margin: 0.75rem 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.brain-tag {
		font-size: 0.72rem;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		background: var(--muted);
		color: var(--lv-text-secondary);
	}
	.brain-content {
		margin-top: 0.5rem;
		max-height: calc(100dvh - 12rem);
		overflow-y: auto;
	}
	.brain-muted {
		margin-top: 1rem;
		font-size: 0.85rem;
		color: var(--lv-text-secondary);
	}
	.brain-err {
		margin-top: 1rem;
		font-size: 0.85rem;
		color: var(--destructive);
	}
</style>
