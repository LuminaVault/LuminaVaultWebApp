<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { meetingBriefEnabled } from '#lib/meeting/meeting-brief.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import type { APNSCategoryPrefsResponse } from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';
	import { Save } from '@lucide/svelte';

	let prefs = $state<APNSCategoryPrefsResponse | null>(null);
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);

	/** The meeting-brief push is opt-in: an absent value is off, and is sent as off. */
	function withDefaults(response: APNSCategoryPrefsResponse): APNSCategoryPrefsResponse {
		return { ...response, meetingBriefEnabled: meetingBriefEnabled(response) };
	}

	async function load() {
		loading = true;
		error = null;
		try {
			prefs = withDefaults(
				await session.api.request<APNSCategoryPrefsResponse>(
					parityEndpoints.settings.notifications()
				)
			);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load notification preferences.';
		} finally {
			loading = false;
		}
	}

	async function save() {
		if (!prefs) return;
		saving = true;
		try {
			prefs = withDefaults(
				await session.api.request<APNSCategoryPrefsResponse>(
					parityEndpoints.settings.notifications(),
					{
						method: 'PUT',
						body: prefs
					}
				)
			);
			toast.success('Notification preferences saved.');
		} finally {
			saving = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
	<PageHeader
		title="Notifications"
		description="Choose which notifications Lumina sends to your devices."
	></PageHeader>

	<StatePanel {loading} {error} empty={!prefs} onRetry={() => void load()}>
		{#if prefs}
			<div class="rounded-lg border border-border/70 bg-card/40 p-4">
				<div class="grid gap-4">
					<label class="flex items-center justify-between gap-4">
						<span>Chat replies</span>
						<input type="checkbox" bind:checked={prefs.chatEnabled} />
					</label>
					<label class="flex items-center justify-between gap-4">
						<span>Nudges</span>
						<input type="checkbox" bind:checked={prefs.nudgeEnabled} />
					</label>
					<label class="flex items-center justify-between gap-4">
						<span>Digest</span>
						<input type="checkbox" bind:checked={prefs.digestEnabled} />
					</label>
					<label class="flex items-center justify-between gap-4">
						<span class="flex flex-col gap-1">
							<span id="meeting-briefs-label">Meeting briefs</span>
							<span id="meeting-briefs-hint" class="text-muted-foreground text-xs">
								A quiet note on your phone 30 minutes before a meeting, only when you've saved
								something relevant. Needs the iOS app's calendar sync.
							</span>
						</span>
						<input
							type="checkbox"
							aria-labelledby="meeting-briefs-label"
							aria-describedby="meeting-briefs-hint"
							bind:checked={prefs.meetingBriefEnabled}
						/>
					</label>
				</div>
				<Button class="mt-5 gap-1" disabled={saving} onclick={() => void save()}>
					<Save class="size-3.5" />
					{saving ? 'Saving…' : 'Save preferences'}
				</Button>
			</div>
		{/if}
	</StatePanel>
</div>
