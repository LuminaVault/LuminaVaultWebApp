<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import type { APNSCategoryPrefsResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft, Save } from '@lucide/svelte';

	let prefs = $state<APNSCategoryPrefsResponse | null>(null);
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			prefs = await session.api.request<APNSCategoryPrefsResponse>(
				parityEndpoints.settings.notifications()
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
			prefs = await session.api.request<APNSCategoryPrefsResponse>(
				parityEndpoints.settings.notifications(),
				{
					method: 'PUT',
					body: prefs
				}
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

<div class="mx-auto flex max-w-3xl flex-col gap-6">
	<PageHeader
		title="Notifications"
		description="Manage the same APNS category preferences surfaced in iOS settings."
		endpoints={['GET /v1/me/apns-categories', 'PUT /v1/me/apns-categories']}
	>
		<Button variant="ghost" size="sm" class="gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
	</PageHeader>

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
				</div>
				<Button class="mt-5 gap-1" disabled={saving} onclick={() => void save()}>
					<Save class="size-3.5" />
					{saving ? 'Saving…' : 'Save preferences'}
				</Button>
			</div>
		{/if}
	</StatePanel>
</div>
