<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { session } from '#lib/stores/session.svelte.js';
	import type { MarketplacePublisher, MarketplaceSubmission } from '#lib/marketplace/types.js';
	import { Check, ShieldAlert, X } from '@lucide/svelte';

	let submissions = $state<MarketplaceSubmission[]>([]);
	let publishers = $state<MarketplacePublisher[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notes = $state<Record<string, string>>({});
	let revokeVersionID = $state('');
	let revokeReason = $state('');

	onMount(() => void load());

	async function load() {
		loading = true;
		try {
			const [submissionResponse, publisherResponse] = await Promise.all([
				session.api.request<{ items: MarketplaceSubmission[] }>(
					'/v1/marketplace/admin/submissions'
				),
				session.api.request<{ items: MarketplacePublisher[] }>('/v1/marketplace/admin/publishers')
			]);
			submissions = submissionResponse.items.filter((item) => item.status === 'in_review');
			publishers = publisherResponse.items;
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

	async function decidePublisher(publisher: MarketplacePublisher, approved: boolean) {
		try {
			await session.api.request(`/v1/marketplace/admin/publishers/${publisher.id}/decision`, {
				method: 'POST',
				body: { approved, note: null }
			});
			publishers = publishers.filter((item) => item.id !== publisher.id);
		} catch {
			error = 'The publisher decision could not be saved.';
		}
	}

	async function revokeVersion(event: SubmitEvent) {
		event.preventDefault();
		try {
			await session.api.request(`/v1/marketplace/admin/versions/${revokeVersionID}/revoke`, {
				method: 'POST',
				body: { reason: revokeReason }
			});
			revokeVersionID = '';
			revokeReason = '';
		} catch {
			error = 'The version could not be revoked.';
		}
	}

	setPageTitle(() => 'Marketplace moderation');
</script>

<svelte:head><title>Marketplace moderation - LuminaVault</title></svelte:head>

<div class="mx-auto flex w-full max-w-5xl flex-col gap-6 pb-12">
	<header>
		<p class="text-primary flex items-center gap-2 text-sm">
			<ShieldAlert class="size-4" />Administrator
		</p>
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
	{:else}<section aria-labelledby="publisher-applications" class="grid gap-4">
			<h2 id="publisher-applications" class="text-xl font-semibold">Publisher applications</h2>
			{#if publishers.length === 0}
				<p class="text-muted-foreground text-sm">No publisher applications are waiting.</p>
			{:else}
				{#each publishers as publisher (publisher.id)}
					<article class="border-border bg-card/55 rounded-2xl border p-5">
						<h3 class="font-semibold">{publisher.displayName}</h3>
						<p class="text-muted-foreground text-sm">@{publisher.handle}</p>
						{#if publisher.bio}<p class="mt-3 text-sm">{publisher.bio}</p>{/if}
						<div class="mt-4 flex gap-2">
							<Button onclick={() => void decidePublisher(publisher, true)}>Approve</Button>
							<Button variant="destructive" onclick={() => void decidePublisher(publisher, false)}
								>Reject</Button
							>
						</div>
					</article>
				{/each}
			{/if}
		</section>

		<form
			class="border-border bg-card/55 grid gap-3 rounded-2xl border p-5"
			onsubmit={revokeVersion}
		>
			<h2 class="text-xl font-semibold">Emergency revocation</h2>
			<p class="text-muted-foreground text-sm">
				Revoking a version immediately disables every affected installation.
			</p>
			<label class="text-sm" for="revoke-version"
				>Version ID<input
					id="revoke-version"
					class="border-border bg-background mt-1 w-full rounded-lg border"
					type="text"
					required
					bind:value={revokeVersionID}
				/></label
			>
			<label class="text-sm" for="revoke-reason"
				>Reason<input
					id="revoke-reason"
					class="border-border bg-background mt-1 w-full rounded-lg border"
					minlength="5"
					required
					bind:value={revokeReason}
				/></label
			>
			<Button variant="destructive" type="submit">Revoke version</Button>
		</form>

		{#if submissions.length === 0}<div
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
			</section>{/if}{/if}
</div>
