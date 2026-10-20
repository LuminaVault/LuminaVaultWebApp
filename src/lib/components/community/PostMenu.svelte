<script lang="ts">
	// Per-post actions. Report and block are never offered on an AI post or
	// on the viewer's own; delete only on their own (`postActions`).
	import { DropdownMenu } from 'bits-ui';
	import { postActions } from '#lib/community/community.svelte.js';
	import type { CommunityPost } from '#lib/community/types.js';
	import Ban from '@lucide/svelte/icons/ban';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Flag from '@lucide/svelte/icons/flag';
	import Trash2 from '@lucide/svelte/icons/trash-2';

	let {
		post,
		onReport,
		onBlock,
		onDelete
	}: {
		post: CommunityPost;
		onReport?: (post: CommunityPost) => void;
		onBlock?: (post: CommunityPost) => void;
		onDelete?: (post: CommunityPost) => void;
	} = $props();

	const actions = $derived(postActions(post));
	const visible = $derived(
		(actions.report && !!onReport) || (actions.block && !!onBlock) || (actions.delete && !!onDelete)
	);

	const itemClass =
		'flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-muted';
</script>

{#if visible}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger
			class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-8 items-center justify-center rounded-lg"
			aria-label="Post actions"
		>
			<Ellipsis class="size-4" />
		</DropdownMenu.Trigger>
		<DropdownMenu.Portal>
			<DropdownMenu.Content
				align="end"
				sideOffset={4}
				class="border-border bg-popover text-popover-foreground z-50 min-w-44 rounded-xl border p-1 shadow-lg"
			>
				{#if actions.report && onReport}
					<DropdownMenu.Item class={itemClass} onSelect={() => onReport(post)}>
						<Flag class="size-4" />Report
					</DropdownMenu.Item>
				{/if}
				{#if actions.block && onBlock}
					<DropdownMenu.Item class={itemClass} onSelect={() => onBlock(post)}>
						<Ban class="size-4" />Block {post.author.displayName ?? 'author'}
					</DropdownMenu.Item>
				{/if}
				{#if actions.delete && onDelete}
					<DropdownMenu.Item class="{itemClass} text-destructive" onSelect={() => onDelete(post)}>
						<Trash2 class="size-4" />Delete
					</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Portal>
	</DropdownMenu.Root>
{/if}
