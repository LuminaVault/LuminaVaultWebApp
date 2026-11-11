<script lang="ts">
	// The tray's "Open": a memory shows its body (loaded by `NodeDetail`); a
	// note shows its title, vault and Space, which is all the graph knows.
	import { resolve } from '$app/paths';
	import type { NodeDetail } from '#lib/brain/node-detail.svelte.js';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Sheet, SheetContent, SheetHeader, SheetTitle } from '#lib/components/ui/sheet/index.js';
	import { cardErrorMessage, cardValue, isCardLoading } from '#lib/dashboard/card-state.js';

	type Props = {
		detail: NodeDetail;
		side: 'right' | 'bottom';
		vaultName: string | null;
		spaceName: string | null;
		/** The Memories screen edits the active vault only. */
		activeVaultId: string | null;
	};

	let { detail, side, vaultName, spaceName, activeVaultId }: Props = $props();

	const memory = $derived(detail.memory ? cardValue(detail.memory) : undefined);
	/** Ids compared in either case: the graph's are uppercase, the session's may not be. */
	const elsewhere = $derived.by(() => {
		const id = detail.node?.vaultID;
		return !!id && !!activeVaultId && id.toLowerCase() !== activeVaultId.toLowerCase();
	});

	function fmtDate(iso?: string): string {
		return iso ? new Date(iso).toLocaleDateString() : '';
	}
</script>

<Sheet bind:open={detail.open}>
	<SheetContent
		{side}
		class={side === 'bottom'
			? 'max-h-[85dvh] gap-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
			: 'w-[26rem] gap-0 sm:max-w-[26rem]'}
	>
		{#if detail.node}
			<SheetHeader class="border-b border-border px-5 pt-5 pb-4">
				<span class="kind">{detail.node.kind === 'memory' ? 'Memory' : 'Note'}</span>
				<SheetTitle>{detail.node.label}</SheetTitle>
				{#if elsewhere}
					<p class="elsewhere">In {vaultName ?? 'another vault'}</p>
				{/if}
				<dl class="facts">
					{#if vaultName && !elsewhere}
						<div>
							<dt>Vault</dt>
							<dd>{vaultName}</dd>
						</div>
					{/if}
					{#if spaceName}
						<div>
							<dt>Space</dt>
							<dd>{spaceName}</dd>
						</div>
					{/if}
				</dl>
			</SheetHeader>

			{#if detail.node.kind === 'memory' && detail.memory}
				<div class="body">
					{#if isCardLoading(detail.memory)}
						<p class="muted">Loading memory…</p>
					{:else if cardErrorMessage(detail.memory)}
						<p class="error" role="alert">{cardErrorMessage(detail.memory)}</p>
					{:else if memory}
						<div class="content">
							<MarkdownContent source={memory.content} />
						</div>
						{#if memory.tags?.length}
							<ul class="tags" aria-label="Tags">
								{#each memory.tags as tag (tag)}<li class="tag">{tag}</li>{/each}
							</ul>
						{/if}
						<p class="muted">Saved {fmtDate(memory.createdAt)}</p>
						{#if elsewhere}
							<p class="muted">Switch to {vaultName ?? 'its vault'} to edit this memory.</p>
						{:else}
							<a
								class="open-link"
								href={resolve(`memories?memory=${encodeURIComponent(detail.node.id)}`)}
								>Open in Memories</a
							>
						{/if}
					{/if}
				</div>
			{/if}
		{/if}
	</SheetContent>
</Sheet>

<style>
	.kind {
		font-size: 0.6875rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--lv-primary);
	}
	.elsewhere {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		margin: 0.25rem 0 0;
		font-size: 0.8125rem;
	}
	.facts div {
		display: flex;
		gap: 0.375rem;
	}
	.facts dt {
		color: var(--muted-foreground);
	}
	.facts dd {
		margin: 0;
		color: var(--foreground);
	}
	.body {
		display: flex;
		min-height: 0;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 0.875rem;
		overflow-y: auto;
		padding: 1rem 1.25rem 1.25rem;
	}
	.content {
		font-size: 0.875rem;
		line-height: 1.55;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.tag {
		padding: 0.125rem 0.5rem;
		border-radius: 999px;
		background: var(--muted);
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}
	.muted {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}
	.error {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--destructive);
	}
	.open-link {
		align-self: flex-start;
		font-size: 0.875rem;
		color: var(--primary);
		text-underline-offset: 4px;
	}
	.open-link:hover {
		text-decoration: underline;
	}
</style>
