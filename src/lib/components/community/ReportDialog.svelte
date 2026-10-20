<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { reportPost } from '#lib/community/community.svelte.js';
	import { communityErrorMessage } from '#lib/community/errors.js';
	import {
		REPORT_REASONS,
		type CommunityPost,
		type CommunityReportReason
	} from '#lib/community/types.js';
	import { toast } from 'svelte-sonner';

	let { post = $bindable(null) }: { post?: CommunityPost | null } = $props();

	let reason = $state<CommunityReportReason | null>(null);
	let note = $state('');
	let sending = $state(false);
	let error = $state<string | null>(null);

	function close() {
		post = null;
		reason = null;
		note = '';
		error = null;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!post || !reason) return;
		sending = true;
		error = null;
		try {
			await reportPost(post.id, reason, note);
			close();
			toast.success('Thanks — a moderator will review it within 24 hours.');
		} catch (cause) {
			error = communityErrorMessage(cause, 'The report could not be sent.');
		} finally {
			sending = false;
		}
	}
</script>

<Dialog.Root bind:open={() => post !== null, (value) => !value && close()}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Report post</Dialog.Title>
			<Dialog.Description>
				Moderators review every report within 24 hours. The author is not told who reported it.
			</Dialog.Description>
		</Dialog.Header>
		<form class="grid gap-4" onsubmit={submit}>
			<fieldset class="grid gap-1.5">
				<legend class="mb-1 text-sm font-medium">Reason</legend>
				{#each REPORT_REASONS as option (option.value)}
					<label class="flex items-center gap-2 text-sm">
						<input type="radio" name="report-reason" value={option.value} bind:group={reason} />
						{option.label}
					</label>
				{/each}
			</fieldset>
			<label class="grid gap-1.5 text-sm" for="report-note">
				Anything else? (optional)
				<textarea
					id="report-note"
					class="border-border bg-background w-full rounded-lg border px-3 py-2 text-sm"
					rows="3"
					maxlength="500"
					bind:value={note}></textarea>
			</label>
			{#if error}
				<p class="text-destructive text-sm" role="alert">{error}</p>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={close}>Cancel</Button>
				<Button type="submit" disabled={!reason || sending}>
					{sending ? 'Sending…' : 'Send report'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
