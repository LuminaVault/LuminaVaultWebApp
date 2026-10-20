<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { deletePost } from '#lib/community/community.svelte.js';
	import { communityErrorMessage } from '#lib/community/errors.js';
	import type { CommunityPost } from '#lib/community/types.js';
	import { toast } from 'svelte-sonner';

	let {
		post = $bindable(null),
		onDeleted
	}: { post?: CommunityPost | null; onDeleted?: (post: CommunityPost) => void } = $props();

	let deleting = $state(false);

	async function confirm() {
		const target = post;
		if (!target) return;
		deleting = true;
		try {
			await deletePost(target.id);
			post = null;
			onDeleted?.(target);
			toast.success('Deleted.');
		} catch (cause) {
			toast.error(communityErrorMessage(cause, 'The post could not be deleted.'));
		} finally {
			deleting = false;
		}
	}
</script>

<Dialog.Root bind:open={() => post !== null, (value) => !value && (post = null)}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Delete this {post?.parentId ? 'reply' : 'thread'}?</Dialog.Title>
			<Dialog.Description
				>It is removed from the board for everyone. This cannot be undone.</Dialog.Description
			>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (post = null)}>Cancel</Button>
			<Button variant="destructive" disabled={deleting} onclick={() => void confirm()}>
				{deleting ? 'Deleting…' : 'Delete'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
