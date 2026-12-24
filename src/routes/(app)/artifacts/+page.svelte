<script lang="ts">
	import { onMount } from 'svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import {
		listHermesArtifacts,
		type HermesArtifact,
		type HermesArtifactKind
	} from '#lib/api/hermes-artifacts.js';
	import { describeHermesMirrorError } from '#lib/api/hermes-mirror.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { RefreshCw } from '@lucide/svelte';

	type Filter = 'all' | HermesArtifactKind;

	let artifacts = $state<HermesArtifact[]>([]);
	let filter = $state<Filter>('all');
	let query = $state('');
	let loading = $state(true);
	let error = $state<string | null>(null);

	const filters: { id: Filter; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'image', label: 'Images' },
		{ id: 'file', label: 'Files' },
		{ id: 'link', label: 'Links' }
	];

	const images = $derived(artifacts.filter((item) => item.kind === 'image'));
	const rest = $derived(artifacts.filter((item) => item.kind !== 'image'));

	async function load() {
		loading = true;
		error = null;
		try {
			const response = await listHermesArtifacts(session.api, {
				kind: filter,
				q: query,
				limit: 100
			});
			artifacts = response.artifacts ?? [];
		} catch (err) {
			error = describeHermesMirrorError(err, 'Could not load artifacts from your Hermes.');
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex w-full max-w-6xl flex-col gap-6">
	<PageHeader
		title="Artifacts"
		description="Images, files and links your Hermes agent produced. Harvested from sessions on your VPS."
	>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div class="flex flex-wrap gap-2" role="tablist" aria-label="Artifact kind">
			{#each filters as item (item.id)}
				<Button
					size="sm"
					variant={filter === item.id ? 'default' : 'outline'}
					onclick={() => {
						filter = item.id;
						void load();
					}}
				>
					{item.label}
				</Button>
			{/each}
		</div>
		<form
			class="flex gap-2"
			onsubmit={(event) => {
				event.preventDefault();
				void load();
			}}
		>
			<Input bind:value={query} placeholder="Search label, path or session" class="w-64" />
			<Button type="submit" size="sm" variant="outline">Search</Button>
		</form>
	</div>

	<StatePanel
		{loading}
		{error}
		empty={artifacts.length === 0}
		emptyTitle="No artifacts yet"
		onRetry={() => void load()}
	>
		{#if images.length > 0}
			<ul class="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
				{#each images as artifact (artifact.id)}
					<li class="border-border/60 bg-card/40 overflow-hidden rounded-lg border">
						<a href={artifact.href} target="_blank" rel="noreferrer" class="block">
							{#if artifact.href.startsWith('http') || artifact.href.startsWith('data:')}
								<img
									src={artifact.href}
									alt={artifact.label}
									class="aspect-square w-full object-cover"
								/>
							{:else}
								<div
									class="bg-muted/40 text-muted-foreground flex aspect-square items-center justify-center p-4 text-center text-xs"
								>
									{artifact.label}
								</div>
							{/if}
						</a>
						<p class="truncate px-2 py-1.5 text-xs">{artifact.label}</p>
					</li>
				{/each}
			</ul>
		{/if}
		{#if rest.length > 0}
			<ul class="flex flex-col gap-2">
				{#each rest as artifact (artifact.id)}
					<li
						class="border-border/50 flex items-center justify-between gap-3 border-b py-2 last:border-0"
					>
						<div class="min-w-0">
							<p class="truncate text-sm font-medium">{artifact.label}</p>
							<p class="text-muted-foreground truncate font-mono text-[11px]">{artifact.value}</p>
						</div>
						<Badge variant="outline">{artifact.kind}</Badge>
					</li>
				{/each}
			</ul>
		{/if}
	</StatePanel>
</div>
