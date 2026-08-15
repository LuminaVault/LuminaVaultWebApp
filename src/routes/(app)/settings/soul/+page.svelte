<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type { SoulResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft, Save } from '@lucide/svelte';

	let markdown = $state('');
	let updatedAt = $state<string | undefined>();
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const response = await session.api.request<SoulResponse>(parityEndpoints.agent.soul());
			markdown = response.markdown;
			updatedAt = response.updatedAt;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load SOUL.md.';
		} finally {
			loading = false;
		}
	}

	async function save() {
		saving = true;
		try {
			const response = await session.api.request<SoulResponse>(parityEndpoints.agent.soul(), {
				method: 'PUT',
				body: { markdown }
			});
			markdown = response.markdown;
			updatedAt = response.updatedAt;
			toast.success('Personality saved.');
		} finally {
			saving = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex max-w-5xl flex-col gap-6">
	<PageHeader
		title="Personality"
		description="Edit the same SOUL.md agent identity that iOS exposes in Settings."
		endpoints={['GET /v1/soul', 'PUT /v1/soul', 'DELETE /v1/soul']}
	>
		<Button variant="ghost" size="sm" class="gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
	</PageHeader>

	<StatePanel {loading} {error} empty={false} onRetry={() => void load()}>
		<div class="flex flex-col gap-3">
			<div class="flex items-center justify-between gap-3">
				<p class="text-muted-foreground text-sm">Last updated: {formatDateTime(updatedAt)}</p>
				<Button
					class="gap-1"
					disabled={saving || markdown.trim().length === 0}
					onclick={() => void save()}
				>
					<Save class="size-3.5" />
					{saving ? 'Saving…' : 'Save'}
				</Button>
			</div>
			<textarea
				class="border-input bg-background min-h-[34rem] rounded-lg border p-4 font-mono text-sm leading-relaxed"
				bind:value={markdown}
				spellcheck="false"></textarea>
		</div>
	</StatePanel>
</div>
