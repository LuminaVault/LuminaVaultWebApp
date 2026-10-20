<script lang="ts">
	// One thread, reply or Daily Post. `href` makes the title a link (the feed);
	// without it the card is the thread itself.
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import type { CommunityPost } from '#lib/community/types.js';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import PostAuthor from './PostAuthor.svelte';
	import PostMenu from './PostMenu.svelte';

	let {
		post,
		href,
		pinned = false,
		onReport,
		onBlock,
		onDelete
	}: {
		post: CommunityPost;
		href?: string;
		pinned?: boolean;
		onReport?: (post: CommunityPost) => void;
		onBlock?: (post: CommunityPost) => void;
		onDelete?: (post: CommunityPost) => void;
	} = $props();
</script>

<article
	class="rounded-2xl border p-5 {pinned
		? 'border-primary/30 bg-primary/5'
		: 'border-border bg-card/55'}"
	aria-label={post.title ?? 'Reply'}
>
	<div class="flex items-start justify-between gap-3">
		<PostAuthor {post} />
		<PostMenu {post} {onReport} {onBlock} {onDelete} />
	</div>
	{#if post.title}
		<h3 class="mt-2 text-lg font-semibold text-balance">
			{#if href}
				<a {href} class="hover:text-primary hover:underline">{post.title}</a>
			{:else}
				{post.title}
			{/if}
		</h3>
	{/if}
	<MarkdownContent source={post.body} class="mt-2 {href ? 'line-clamp-4' : ''}" />
	{#if !post.parentId && href}
		<p class="text-muted-foreground mt-3 flex items-center gap-1.5 text-xs">
			<MessageSquare class="size-3.5" aria-hidden="true" />
			{post.replyCount === 1 ? '1 reply' : `${post.replyCount} replies`}
		</p>
	{/if}
</article>
