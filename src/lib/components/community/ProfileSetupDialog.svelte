<script lang="ts">
	// First-post gate: a public handle, a display name, and acceptance of the
	// Community Guidelines. Also shown again when the Guidelines version moves.
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { COMMUNITY_GUIDELINES_ANCHOR } from '#lib/brand/legal.js';
	import { communityStatus } from '#lib/community/community.svelte.js';
	import { communityErrorMessage } from '#lib/community/errors.js';
	import { HANDLE_PATTERN } from '#lib/community/types.js';
	import { resolveRoute } from '#lib/navigation/resolve-route.js';

	let { open = $bindable(false), onSaved }: { open?: boolean; onSaved?: () => void } = $props();

	let handle = $state(communityStatus.me?.profile?.handle ?? '');
	let displayName = $state(communityStatus.me?.profile?.displayName ?? '');
	let agreed = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);

	const handleValid = $derived(HANDLE_PATTERN.test(handle.trim()));
	const nameValid = $derived(displayName.trim().length >= 1 && displayName.trim().length <= 40);
	const canSave = $derived(handleValid && nameValid && agreed && !saving);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!canSave) return;
		saving = true;
		error = null;
		try {
			await communityStatus.saveProfile({ handle, displayName });
			open = false;
			onSaved?.();
		} catch (cause) {
			error = communityErrorMessage(cause, 'Your profile could not be saved.');
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Join the Community</Dialog.Title>
			<Dialog.Description>
				Your handle and display name are the only things other members see. Your vault stays
				private.
			</Dialog.Description>
		</Dialog.Header>
		<form class="grid gap-4" onsubmit={save}>
			<label class="grid gap-1.5 text-sm" for="community-handle">
				Handle
				<Input
					id="community-handle"
					bind:value={handle}
					autocomplete="off"
					autocapitalize="none"
					spellcheck={false}
					placeholder="e.g. night_owl"
					aria-invalid={handle.length > 0 && !handleValid}
					aria-describedby="community-handle-hint"
				/>
				<span id="community-handle-hint" class="text-muted-foreground text-xs">
					3–20 lowercase letters, digits or underscores. Not your account username.
				</span>
			</label>
			<label class="grid gap-1.5 text-sm" for="community-display-name">
				Display name
				<Input id="community-display-name" bind:value={displayName} maxlength={40} />
			</label>
			<label class="flex items-start gap-2 text-sm">
				<input type="checkbox" class="mt-0.5 rounded" bind:checked={agreed} required />
				<span>
					I agree to the
					<a
						class="text-primary underline"
						href={resolveRoute(`terms#${COMMUNITY_GUIDELINES_ANCHOR}`)}
						target="_blank"
						rel="noopener">Community Guidelines</a
					>
				</span>
			</label>
			{#if error}
				<p class="text-destructive text-sm" role="alert">{error}</p>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={!canSave}>{saving ? 'Saving…' : 'Continue'}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
