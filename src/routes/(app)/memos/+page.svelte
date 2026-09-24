<script lang="ts">
	import { resolve } from '$app/paths';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { formatDateTime } from '#lib/parity/format.js';
	import { session } from '#lib/stores/session.svelte.js';
	import type { components } from '#lib/types/generated/api.js';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { NotebookPen, RefreshCw } from '@lucide/svelte';

	type MemoSummary = components['schemas']['MemoSummaryDTO'];
	type MemoListResponse = components['schemas']['MemoListResponse'];
	type MemoGenerateResponse = components['schemas']['MemoGenerateResponse'];

	let memos = $state<MemoSummary[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let topic = $state('');
	let depth = $state<'quick' | 'deep'>('quick');
	let generating = $state(false);
	/** The memo just written, shown inline so the result is not a dead end. */
	let latest = $state<MemoGenerateResponse | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const response = await session.api.request<MemoListResponse>(parityEndpoints.agent.memos());
			memos = response.memos ?? [];
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not load memos.';
		} finally {
			loading = false;
		}
	}

	async function generate() {
		const trimmed = topic.trim();
		if (!trimmed || generating) return;
		generating = true;
		latest = null;
		try {
			latest = await session.api.request<MemoGenerateResponse>(parityEndpoints.agent.memos(), {
				method: 'POST',
				body: { topic: trimmed, depth }
			});
			topic = '';
			toast.success('Memo saved to your vault.');
			// The new memo belongs in the list without a manual refresh.
			await load();
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not write that memo.');
		} finally {
			generating = false;
		}
	}

	onMount(() => void load());
</script>

<div class="mx-auto flex max-w-4xl flex-col gap-6">
	<PageHeader
		title="Notebook"
		description="Ask Lumina to think something through and keep the result."
	>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<form
		class="border-border/80 bg-card/40 flex flex-col gap-3 rounded-2xl border p-4"
		onsubmit={(event) => {
			event.preventDefault();
			void generate();
		}}
	>
		<Input bind:value={topic} placeholder="What should Lumina think about?" aria-label="Topic" />

		<div class="flex flex-wrap items-center gap-2">
			<!--
				`depth` is the server's own enum. "Deep" runs a longer agent loop,
				so the labels say what the wait buys rather than naming the value.
			-->
			<div class="flex gap-1" role="radiogroup" aria-label="How much thinking">
				<Button
					type="button"
					role="radio"
					aria-checked={depth === 'quick'}
					variant={depth === 'quick' ? 'default' : 'outline'}
					size="sm"
					onclick={() => (depth = 'quick')}>Quick</Button
				>

				<Button
					type="button"
					role="radio"
					aria-checked={depth === 'deep'}
					variant={depth === 'deep' ? 'default' : 'outline'}
					size="sm"
					onclick={() => (depth = 'deep')}>Deep</Button
				>
			</div>

			<Button type="submit" class="ml-auto gap-1.5" disabled={!topic.trim() || generating}>
				<NotebookPen class="size-3.5" />
				{generating ? 'Thinking…' : 'Write memo'}
			</Button>
		</div>

		{#if generating}
			<p class="text-muted-foreground text-sm" aria-live="polite">
				Lumina is reading your vault and writing this up. A deep memo takes longer.
			</p>
		{/if}
	</form>

	{#if latest}
		<article class="border-border/80 bg-card/50 rounded-2xl border p-5">
			<h2 class="mb-3 text-sm font-semibold">Just written</h2>
			<MarkdownContent source={latest.markdown} finalized />
		</article>
	{/if}

	<StatePanel
		{loading}
		{error}
		empty={memos.length === 0}
		emptyTitle="Lumina's notebook is empty"
		emptyDescription="Ask it to think something through and the memo lands here."
		onRetry={() => void load()}
	>
		<ul class="flex flex-col gap-2">
			{#each memos as memo (memo.id)}
				<li>
					<!--
						A memo is a vault file, so opening one is just the vault reader
						at its path — the same deep-link a citation chip uses.
					-->
					<a
						href="{resolve('vault')}?path={encodeURIComponent(memo.path)}"
						class="border-border/80 bg-card/40 hover:border-border hover:bg-card/70 flex flex-col gap-1 rounded-2xl border px-4 py-3 transition-colors"
					>
						<span class="text-sm font-medium">{memo.title}</span>
						{#if memo.summary}
							<span class="text-muted-foreground line-clamp-2 text-sm">{memo.summary}</span>
						{/if}
						<span class="text-muted-foreground text-xs">{formatDateTime(memo.createdAt)}</span>
					</a>
				</li>
			{/each}
		</ul>
	</StatePanel>
</div>
