<script lang="ts">
	// Start a thread. The server moderates before anyone else sees it: a
	// `pending` result is visible only to its author, with a badge.
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { createThread } from '#lib/community/community.svelte.js';
	import { communityErrorMessage, needsProfileSetup } from '#lib/community/errors.js';
	import type { CommunityPost } from '#lib/community/types.js';
	import { toast } from 'svelte-sonner';

	let {
		onPosted,
		onNeedsProfile
	}: { onPosted: (post: CommunityPost) => void; onNeedsProfile: () => void } = $props();

	let title = $state('');
	let body = $state('');
	let posting = $state(false);
	let error = $state<string | null>(null);

	const valid = $derived(
		title.trim().length >= 3 &&
			title.trim().length <= 120 &&
			body.trim().length >= 1 &&
			body.trim().length <= 4000
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!valid || posting) return;
		posting = true;
		error = null;
		try {
			const post = await createThread({ title, body });
			title = '';
			body = '';
			onPosted(post);
			if (post.status === 'pending') toast('Posted — awaiting review before others can see it.');
		} catch (cause) {
			if (needsProfileSetup(cause)) onNeedsProfile();
			error = communityErrorMessage(cause, 'Your post could not be published.');
		} finally {
			posting = false;
		}
	}
</script>

<form class="border-border bg-card/55 grid gap-3 rounded-2xl border p-5" onsubmit={submit}>
	<h2 class="font-semibold">Start a thread</h2>
	<label class="sr-only" for="thread-title">Title</label>
	<Input id="thread-title" bind:value={title} maxlength={120} placeholder="Title" />
	<label class="sr-only" for="thread-body">Post</label>
	<textarea
		id="thread-body"
		class="border-border bg-background w-full rounded-lg border px-3 py-2 text-sm"
		rows="4"
		maxlength="4000"
		placeholder="Share a question, a workflow, or something you learned"
		bind:value={body}></textarea>
	{#if error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}
	<div class="flex items-center justify-between gap-3">
		<span class="text-muted-foreground text-xs">Posts are public to every LuminaVault member.</span>
		<Button type="submit" disabled={!valid || posting}>{posting ? 'Posting…' : 'Post'}</Button>
	</div>
</form>
