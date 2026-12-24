<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import PostCard from '#lib/components/community/PostCard.svelte';
	import {
		adminDecide,
		adminQueue,
		adminSuspend,
		communityStatus
	} from '#lib/community/community.svelte.js';
	import { communityErrorMessage } from '#lib/community/errors.js';
	import type {
		CommunityAdminAction,
		CommunityAdminQueueItem,
		CommunityQueueFilter
	} from '#lib/community/types.js';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import Check from '@lucide/svelte/icons/check';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';

	const filters: Array<{ value: CommunityQueueFilter; label: string }> = [
		{ value: 'open', label: 'Reported' },
		{ value: 'pending', label: 'Pending' },
		{ value: 'hidden', label: 'Hidden' },
		{ value: 'all', label: 'All' }
	];

	let filter = $state<CommunityQueueFilter>('open');
	let items = $state<CommunityAdminQueueItem[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let reasons = $state<Record<string, string>>({});

	setPageTitle(() => 'Community moderation');

	onMount(() => {
		void (async () => {
			await communityStatus.load();
			if (communityStatus.isModerator) await load();
			else loading = false;
		})();
	});

	async function load() {
		loading = true;
		error = null;
		try {
			items = await adminQueue(filter);
		} catch (cause) {
			error = communityErrorMessage(cause, 'The moderation queue could not be loaded.');
		} finally {
			loading = false;
		}
	}

	async function decide(item: CommunityAdminQueueItem, action: CommunityAdminAction) {
		try {
			await adminDecide(item.post.id, action, reasons[item.post.id] ?? '');
			items = items.filter((entry) => entry.post.id !== item.post.id);
			toast.success(
				action === 'hide' ? 'Hidden.' : action === 'restore' ? 'Restored.' : 'Removed.'
			);
		} catch (cause) {
			toast.error(communityErrorMessage(cause, 'The decision could not be saved.'));
		}
	}

	async function suspend(item: CommunityAdminQueueItem, days: number | null) {
		const profileId = item.post.author.profileId;
		if (!profileId) return;
		const until = days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString();
		try {
			await adminSuspend(profileId, until);
			toast.success(days === null ? 'Posting reinstated.' : `Posting suspended for ${days} days.`);
		} catch (cause) {
			toast.error(communityErrorMessage(cause, 'The suspension could not be saved.'));
		}
	}
</script>

<svelte:head><title>Community moderation - LuminaVault</title></svelte:head>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-6 pb-12">
	<header>
		<p class="text-primary flex items-center gap-2 text-sm">
			<ShieldAlert class="size-4" />Moderator
		</p>
		<p class="text-muted-foreground mt-2 text-sm">
			Act on every report within 24 hours. Hide keeps a post for review; remove is final.
		</p>
	</header>

	{#if !communityStatus.me && !communityStatus.error}
		<div class="border-border bg-card/45 h-52 animate-pulse rounded-2xl border"></div>
	{:else if !communityStatus.isModerator}
		<div class="border-destructive/40 bg-destructive/5 rounded-2xl border p-6" role="alert">
			Moderator access is required.
			<a class="ml-1 underline" href={resolve('community')}>Back to the board</a>
		</div>
	{:else}
		<Tabs.Root
			bind:value={() => filter, (value) => ((filter = value as CommunityQueueFilter), void load())}
		>
			<Tabs.List>
				{#each filters as option (option.value)}
					<Tabs.Trigger value={option.value}>{option.label}</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</Tabs.Root>

		{#if loading}
			<div class="border-border bg-card/45 h-52 animate-pulse rounded-2xl border"></div>
		{:else if error}
			<div class="border-destructive/40 bg-destructive/5 rounded-2xl border p-6" role="alert">
				{error}<Button class="mt-4" variant="outline" onclick={() => void load()}>Try again</Button>
			</div>
		{:else if items.length === 0}
			<div class="border-border bg-card/45 rounded-2xl border p-10 text-center">
				<Check class="text-primary mx-auto size-8" />
				<h2 class="mt-4 font-semibold">Queue is clear</h2>
				<p class="text-muted-foreground mt-1 text-sm">Nothing here needs a decision.</p>
			</div>
		{:else}
			<section class="grid gap-5">
				{#each items as item (item.post.id)}
					<div class="grid gap-3">
						<div class="flex flex-wrap items-center gap-2 text-sm">
							<Badge variant="outline" class="capitalize">{item.post.status}</Badge>
							{#if item.openReports > 0}
								<Badge variant="destructive">
									{item.openReports} open {item.openReports === 1 ? 'report' : 'reports'}
								</Badge>
							{/if}
							{#each item.reportReasons as reason (reason)}
								<Badge variant="secondary">{reason.replace('_', ' ')}</Badge>
							{/each}
							{#if item.moderationCategory}
								<span class="text-muted-foreground">Auto-check: {item.moderationCategory}</span>
							{/if}
							{#if item.hiddenReason}
								<span class="text-muted-foreground">Hidden: {item.hiddenReason}</span>
							{/if}
						</div>
						<PostCard post={item.post} />
						<label class="text-sm" for="reason-{item.post.id}">
							Reason (optional)
							<input
								id="reason-{item.post.id}"
								class="border-border bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm"
								bind:value={reasons[item.post.id]}
							/>
						</label>
						<div class="flex flex-wrap gap-2">
							{#if item.post.status === 'hidden' || item.post.status === 'pending'}
								<Button onclick={() => void decide(item, 'restore')}>Restore</Button>
							{/if}
							{#if item.post.status !== 'hidden'}
								<Button variant="outline" onclick={() => void decide(item, 'hide')}>Hide</Button>
							{/if}
							<Button variant="destructive" onclick={() => void decide(item, 'remove')}>
								Remove
							</Button>
							{#if item.post.author.profileId}
								<Button variant="ghost" onclick={() => void suspend(item, 7)}>
									Suspend author 7 days
								</Button>
								<Button variant="ghost" onclick={() => void suspend(item, null)}>Reinstate</Button>
							{/if}
						</div>
					</div>
				{/each}
			</section>
		{/if}
	{/if}
</div>
