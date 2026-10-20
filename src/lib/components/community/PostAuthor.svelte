<script lang="ts">
	// Who wrote a post. An AI post shows "LuminaVault" and the server's
	// `aiLabel` verbatim as a badge — the wording is the server's, never ours.
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { authorName } from '#lib/community/community.svelte.js';
	import type { CommunityPost } from '#lib/community/types.js';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import Sparkles from '@lucide/svelte/icons/sparkles';

	let { post }: { post: CommunityPost } = $props();

	const isAI = $derived(post.author.kind === 'ai');
</script>

<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
	<span class="truncate font-medium">{authorName(post)}</span>
	{#if !isAI && post.author.handle}
		<span class="text-muted-foreground truncate">@{post.author.handle}</span>
	{/if}
	{#if isAI}
		<Badge variant="secondary" data-testid="ai-label">
			<Sparkles aria-hidden="true" />{post.aiLabel ?? 'AI'}
		</Badge>
	{/if}
	{#if post.status === 'pending'}
		<Badge variant="outline">Awaiting review</Badge>
	{/if}
	<span class="text-muted-foreground text-xs">
		<time datetime={post.createdAt}>{formatRelativeTime(post.createdAt)}</time>
	</span>
</div>
