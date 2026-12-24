<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '#lib/components/ui/button/index.js';
	import PostCard from '#lib/components/community/PostCard.svelte';
	import ProfileSetupDialog from '#lib/components/community/ProfileSetupDialog.svelte';
	import ReportDialog from '#lib/components/community/ReportDialog.svelte';
	import DeletePostDialog from '#lib/components/community/DeletePostDialog.svelte';
	import CommunityUnavailable from '#lib/components/community/CommunityUnavailable.svelte';
	import {
		blockAuthor,
		communityStatus,
		createReply,
		fetchPost,
		repliesPager
	} from '#lib/community/community.svelte.js';
	import { communityErrorMessage, needsProfileSetup } from '#lib/community/errors.js';
	import type { CommunityPost } from '#lib/community/types.js';
	import { LEGAL } from '#lib/brand/legal.js';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';

	const postID = page.params.postID ?? '';
	const replies = repliesPager(postID);
	let thread = $state<CommunityPost | null>(null);
	let loadError = $state<string | null>(null);
	let reply = $state('');
	let replying = $state(false);
	let replyError = $state<string | null>(null);
	let setupOpen = $state(false);
	let reporting = $state<CommunityPost | null>(null);
	let deleting = $state<CommunityPost | null>(null);

	setPageTitle(() => thread?.title ?? 'Community');

	onMount(() => void load());

	async function load() {
		loadError = null;
		await communityStatus.load();
		if (!communityStatus.enabled) return;
		try {
			thread = await fetchPost(postID);
			void replies.refresh();
		} catch (cause) {
			loadError = communityErrorMessage(cause, 'This thread could not be loaded.');
		}
	}

	async function sendReply(event: SubmitEvent) {
		event.preventDefault();
		const body = reply.trim();
		if (!thread || !body || replying) return;
		if (communityStatus.composer === 'setup') {
			setupOpen = true;
			return;
		}
		replying = true;
		replyError = null;
		try {
			const created = await createReply(thread.id, body);
			reply = '';
			// Replies run oldest first, so a new one belongs at the end — once the
			// end is loaded. Until then it would sit above replies it postdates.
			if (!replies.hasMore) replies.append(created);
			thread = { ...thread, replyCount: thread.replyCount + 1 };
			if (created.status === 'pending') toast('Replied — awaiting review before others see it.');
		} catch (cause) {
			if (needsProfileSetup(cause)) {
				setupOpen = true;
				void communityStatus.load(true);
			}
			replyError = communityErrorMessage(cause, 'Your reply could not be posted.');
		} finally {
			replying = false;
		}
	}

	async function block(post: CommunityPost) {
		const profileId = post.author.profileId;
		if (!profileId) return;
		try {
			await blockAuthor(profileId, [replies]);
			toast.success(`Blocked ${post.author.displayName ?? 'member'}. Their posts are hidden.`);
			if (thread?.author.profileId === profileId) await goto(resolve('community'));
		} catch (cause) {
			toast.error(communityErrorMessage(cause, 'Could not block that member.'));
		}
	}

	async function onDeleted(post: CommunityPost) {
		if (post.id === thread?.id) {
			await goto(resolve('community'));
			return;
		}
		replies.remove(post.id);
		if (thread) thread = { ...thread, replyCount: Math.max(0, thread.replyCount - 1) };
	}

	const actions = {
		onReport: (target: CommunityPost) => (reporting = target),
		onBlock: (target: CommunityPost) => void block(target),
		onDelete: (target: CommunityPost) => (deleting = target)
	};
</script>

<svelte:head><title>{thread?.title ?? 'Community'} - LuminaVault</title></svelte:head>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-12">
	<a
		href={resolve('community')}
		class="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1.5 text-sm"
	>
		<ArrowLeft class="size-4" />All threads
	</a>

	{#if communityStatus.me && !communityStatus.enabled}
		<CommunityUnavailable />
	{:else if loadError}
		<div class="border-destructive/40 bg-destructive/5 rounded-2xl border p-6" role="alert">
			{loadError}
			<Button class="mt-4" variant="outline" onclick={() => void load()}>Try again</Button>
		</div>
	{:else if !thread}
		<div class="border-border bg-card/45 h-52 animate-pulse rounded-2xl border"></div>
	{:else}
		<PostCard post={thread} pinned={thread.isDailyPost} {...actions} />

		<section aria-label="Replies" class="grid gap-3 pl-0 sm:pl-6">
			<h2 class="text-muted-foreground text-sm font-medium">
				{thread.replyCount === 1 ? '1 reply' : `${thread.replyCount} replies`}
			</h2>
			{#each replies.items as item (item.id)}
				<PostCard post={item} {...actions} />
			{/each}
			{#if replies.loading && !replies.loaded}
				<div class="border-border bg-card/45 h-24 animate-pulse rounded-2xl border"></div>
			{/if}
			{#if replies.error}
				<p class="text-destructive text-sm" role="alert">{replies.error}</p>
			{/if}
			{#if replies.hasMore}
				<Button
					variant="outline"
					class="justify-self-center"
					disabled={replies.loadingMore}
					onclick={() => void replies.loadMore()}
				>
					{replies.loadingMore ? 'Loading…' : 'Load more replies'}
				</Button>
			{/if}

			{#if communityStatus.composer === 'ready' || communityStatus.composer === 'setup'}
				<form
					class="border-border bg-card/55 grid gap-3 rounded-2xl border p-4"
					onsubmit={sendReply}
				>
					<label class="sr-only" for="reply-body">Reply</label>
					<textarea
						id="reply-body"
						class="border-border bg-background w-full rounded-lg border px-3 py-2 text-sm"
						rows="3"
						maxlength="4000"
						placeholder="Write a reply"
						bind:value={reply}></textarea>
					{#if replyError}
						<p class="text-destructive text-sm" role="alert">{replyError}</p>
					{/if}
					<Button type="submit" class="justify-self-end" disabled={!reply.trim() || replying}>
						{replying ? 'Replying…' : 'Reply'}
					</Button>
				</form>
			{:else if communityStatus.composer === 'suspended'}
				<p class="text-muted-foreground text-sm">Your posting is paused by a moderator.</p>
			{/if}
		</section>
	{/if}

	<p class="text-muted-foreground text-xs">
		Something wrong that a report does not cover?
		<a class="underline" href="mailto:{LEGAL.supportEmail}">Contact support</a>.
	</p>
</div>

<ProfileSetupDialog bind:open={setupOpen} />
<ReportDialog bind:post={reporting} />
<DeletePostDialog bind:post={deleting} {onDeleted} />
