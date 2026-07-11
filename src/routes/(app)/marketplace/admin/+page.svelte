<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { session } from '$lib/stores/session.svelte';
	import type { MarketplaceSubmission } from '$lib/marketplace/types';
	import { Check, ShieldAlert, X } from '@lucide/svelte';

	let submissions = $state<MarketplaceSubmission[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notes = $state<Record<string, string>>({});

	onMount(() => void load());

	async function load() {
		loading = true;
		try {
			const response = await session.api.request<{ items: MarketplaceSubmission[] }>(
				'/v1/marketplace/admin/submissions'
			);
			submissions = response.items.filter((item) => item.status === 'in_review');
		} catch {
			error = 'The moderation queue could not be loaded.';
		} finally {
			loading = false;
		}
	}

	async function decide(submission: MarketplaceSubmission, approved: boolean) {
		try {
			await session.api.request(`/v1/marketplace/admin/submissions/${submission.id}/decision`, {
				method: 'POST',
				body: { approved, note: notes[submission.id]?.trim() || null }
			});
			submissions = submissions.filter((item) => item.id !== submission.id);
		} catch {
			error = 'The moderation decision could not be saved.';
		}
	}
</script>

<svelte:head><title>Marketplace moderation - LuminaVault</title></svelte:head>

<div class="mx-auto flex max-w-5xl flex-col gap-6 pb-12">
	<header>
		<p class="text-primary flex items-center gap-2 text-sm">
			<ShieldAlert class="size-4" />Administrator
		</p>
		<h1 class="mt-2 text-3xl tracking-tight lv-display">Marketplace moderation</h1>
		<p class="text-muted-foreground mt-2 text-sm">
			Review every executable version before it can be installed.
		</p>
	</header>
	{#if !session.isAdmin}<div
			class="border-destructive/40 bg-destructive/5 rounded-2xl border p-6"
			role="alert"
		>
			Administrator access is required.
		</div>
	{:else if loading}<div
			class="border-border bg-card/45 h-52 animate-pulse rounded-2xl border"
		></div>
	{:else if error}<div
			class="border-destructive/40 bg-destructive/5 rounded-2xl border p-6"
			role="alert"
		>
			{error}<Button class="mt-4" variant="outline" onclick={() => void load()}>Try again</Button>
		</div>
	{:else if submissions.length === 0}<div
			class="border-border bg-card/45 rounded-2xl border p-10 text-center"
		>
			<Check class="text-primary mx-auto size-8" />
			<h2 class="mt-4 font-semibold">Queue is clear</h2>
			<p class="text-muted-foreground mt-1 text-sm">No versions are waiting for review.</p>
		</div>
	{:else}<section class="grid gap-4">
			{#each submissions as submission (submission.id)}<article
					class="border-border bg-card/55 rounded-2xl border p-5"
				>
					<div class="flex flex-wrap justify-between gap-3">
						<div>
							<h2 class="font-semibold">{submission.pluginSlug}</h2>
							<p class="text-muted-foreground mt-1 font-mono text-xs">{submission.versionId}</p>
						</div>
						<span class="text-sm capitalize">{submission.status.replace('_', ' ')}</span>
					</div>
					<label class="mt-4 block text-sm" for={`note-${submission.id}`}
						>Review note<textarea
							id={`note-${submission.id}`}
							class="border-border bg-background mt-1 w-full rounded-lg border"
							rows="3"
							bind:value={notes[submission.id]}></textarea></label
					>
					<div class="mt-4 flex gap-2">
						<Button class="gap-2" onclick={() => void decide(submission, true)}
							><Check class="size-4" />Approve</Button
						><Button
							class="gap-2"
							variant="destructive"
							onclick={() => void decide(submission, false)}><X class="size-4" />Reject</Button
						>
					</div>
				</article>{/each}
		</section>{/if}
</div>
