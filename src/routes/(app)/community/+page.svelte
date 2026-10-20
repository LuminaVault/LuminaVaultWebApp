<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '#lib/components/ui/button/index.js';
	import PostCard from '#lib/components/community/PostCard.svelte';
	import ThreadComposer from '#lib/components/community/ThreadComposer.svelte';
	import ProfileSetupDialog from '#lib/components/community/ProfileSetupDialog.svelte';
	import ReportDialog from '#lib/components/community/ReportDialog.svelte';
	import DeletePostDialog from '#lib/components/community/DeletePostDialog.svelte';
	import CommunityUnavailable from '#lib/components/community/CommunityUnavailable.svelte';
	import {
		blockAuthor,
		communityStatus,
		fetchTodayDaily,
		threadsPager
	} from '#lib/community/community.svelte.js';
	import { communityErrorMessage } from '#lib/community/errors.js';
	import type { CommunityPost } from '#lib/community/types.js';
	import { COMMUNITY_GUIDELINES_ANCHOR } from '#lib/brand/legal.js';
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import UserPlus from '@lucide/svelte/icons/user-plus';

	const feed = threadsPager();
	let daily = $state<CommunityPost | null>(null);
	let setupOpen = $state(false);
	let reporting = $state<CommunityPost | null>(null);
	let deleting = $state<CommunityPost | null>(null);

	onMount(() => {
		void (async () => {
			await communityStatus.load();
			if (!communityStatus.enabled) return;
			void feed.refresh();
			try {
				daily = await fetchTodayDaily();
			} catch {
				daily = null;
			}
		})();
	});

	async function block(post: CommunityPost) {
		const profileId = post.author.profileId;
		if (!profileId) return;
		try {
			await blockAuthor(profileId, [feed]);
			toast.success(`Blocked ${post.author.displayName ?? 'member'}. Their posts are hidden.`);
		} catch (cause) {
			toast.error(communityErrorMessage(cause, 'Could not block that member.'));
		}
	}
</script>

<svelte:head><title>Community - LuminaVault</title></svelte:head>

<div class="mx-auto flex max-w-3xl flex-col gap-6 pb-12">
	{#if !communityStatus.me && (communityStatus.loading || !communityStatus.error)}
		<div class="border-border bg-card/45 h-52 animate-pulse rounded-2xl border"></div>
	{:else if communityStatus.error}
		<div class="border-destructive/40 bg-destructive/5 rounded-2xl border p-6" role="alert">
			{communityStatus.error}
			<Button class="mt-4" variant="outline" onclick={() => void communityStatus.load(true)}>
				Try again
			</Button>
		</div>
	{:else if !communityStatus.enabled}
		<CommunityUnavailable />
	{:else}
		<header class="flex flex-wrap items-end justify-between gap-4">
			<div>
				<h2 class="lv-display text-3xl tracking-tight">Community</h2>
				<p class="text-muted-foreground mt-2 max-w-xl text-sm leading-6">
					Questions, workflows and ideas from people using LuminaVault. Be kind — read the
					<a
						class="text-primary underline"
						href={resolveRoute(`terms#${COMMUNITY_GUIDELINES_ANCHOR}`)}>Community Guidelines</a
					>.
				</p>
			</div>
			{#if communityStatus.isModerator}
				<Button variant="outline" href={resolve('community/admin')} class="gap-2">
					<ShieldCheck class="size-4" />Moderation
				</Button>
			{/if}
		</header>

		{#if daily}
			<section aria-label="Daily Post">
				<PostCard post={daily} href={resolve(`community/${daily.id}`)} pinned />
			</section>
		{/if}

		{#if communityStatus.composer === 'ready'}
			<ThreadComposer
				onPosted={(post) => feed.prepend(post)}
				onNeedsProfile={() => {
					setupOpen = true;
					void communityStatus.load(true);
				}}
			/>
		{:else if communityStatus.composer === 'setup'}
			<div
				class="border-border bg-card/55 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5"
			>
				<div>
					<h2 class="font-semibold">Start a thread</h2>
					<p class="text-muted-foreground mt-1 text-sm">
						Pick a public handle and accept the Community Guidelines to post.
					</p>
				</div>
				<Button class="gap-2" onclick={() => (setupOpen = true)}>
					<UserPlus class="size-4" />Set up profile
				</Button>
			</div>
		{:else if communityStatus.composer === 'suspended'}
			<p class="border-border bg-card/45 text-muted-foreground rounded-2xl border p-5 text-sm">
				Your posting is paused by a moderator. You can still read the board.
			</p>
		{/if}

		<section aria-label="Threads" class="grid gap-3">
			{#if feed.loading && !feed.loaded}
				{#each Array(3), index (index)}
					<div class="border-border bg-card/45 h-32 animate-pulse rounded-2xl border"></div>
				{/each}
			{:else if feed.loaded && feed.items.length === 0}
				<p
					class="border-border bg-card/45 text-muted-foreground rounded-2xl border p-10 text-center text-sm"
				>
					No threads yet. Start the first one.
				</p>
			{:else}
				{#each feed.items as post (post.id)}
					<PostCard
						{post}
						href={resolve(`community/${post.id}`)}
						onReport={(target) => (reporting = target)}
						onBlock={(target) => void block(target)}
						onDelete={(target) => (deleting = target)}
					/>
				{/each}
			{/if}
			{#if feed.error}
				<p class="text-destructive text-sm" role="alert">{feed.error}</p>
			{/if}
			{#if feed.hasMore}
				<Button
					variant="outline"
					class="justify-self-center"
					disabled={feed.loadingMore}
					onclick={() => void feed.loadMore()}
				>
					{feed.loadingMore ? 'Loading…' : 'Load more'}
				</Button>
			{/if}
		</section>
	{/if}
</div>

<ProfileSetupDialog bind:open={setupOpen} />
<ReportDialog bind:post={reporting} />
<DeletePostDialog bind:post={deleting} onDeleted={(post) => feed.remove(post.id)} />
