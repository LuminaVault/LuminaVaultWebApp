<script lang="ts">
	import { SHIPPED } from '#lib/shipped-features.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import {
		listAgentInstances,
		listAgentSessions,
		sourceLabel,
		type AgentInstance,
		type AgentInstanceErrorDTO,
		type AgentSession
	} from '#lib/api/agents.js';
	import { formatRelativeTime, friendlyLoadError } from '#lib/dashboard/format.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { Bot, MessagesSquare, RefreshCw, Server } from '@lucide/svelte';

	let instances = $state<AgentInstance[]>([]);
	let sessions = $state<AgentSession[]>([]);
	let instanceErrors = $state<AgentInstanceErrorDTO[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let instanceFilter = $state('');
	let profileFilter = $state('');
	let sourceFilter = $state('');
	let liveOnly = $state(false);

	const profiles = $derived([...new Set(instances.flatMap((i) => i.profiles))].sort());
	const sources = $derived([...new Set(sessions.map((s) => s.source))].sort());
	const hasByo = $derived(instances.some((i) => i.kind === 'byo'));
	const liveCount = $derived(sessions.filter((s) => s.isActive).length);

	async function loadSessions() {
		const response = await listAgentSessions(session.api, {
			instance: instanceFilter || undefined,
			profile: profileFilter || undefined,
			source: sourceFilter || undefined,
			live: liveOnly
		});
		sessions = response.sessions;
		instanceErrors = response.errors;
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [list] = await Promise.all([listAgentInstances(session.api), loadSessions()]);
			instances = list.instances;
		} catch (err) {
			error = friendlyLoadError(err, 'Could not load your agents.');
		} finally {
			loading = false;
		}
	}

	async function applyFilters() {
		try {
			await loadSessions();
		} catch (err) {
			error = friendlyLoadError(err, 'Could not load sessions.');
		}
	}

	function instanceName(id: string): string {
		return instances.find((i) => i.id === id)?.name ?? id;
	}

	const statusCopy: Record<AgentInstance['status'], string> = {
		ok: 'Online',
		outdated: 'Update Hermes to see every profile',
		unreachable: 'Not answering'
	};

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex w-full max-w-5xl flex-col gap-6 pb-12">
	<PageHeader
		title="Agents"
		description="Every agent working for you — in the app, on Telegram, on your own server — with each conversation's full log."
	>
		<Button href={resolve('agents/rooms')} variant="outline" size="sm" class="gap-1"
			><MessagesSquare class="size-3.5" />Rooms</Button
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

	<StatePanel {loading} {error} onRetry={() => void load()}>
		<section class="grid gap-3 sm:grid-cols-2">
			{#each instances as instance (instance.id)}
				<article class="border-border/60 bg-card/40 flex flex-col gap-2 rounded-lg border p-4">
					<div class="flex items-center gap-2">
						{#if instance.kind === 'central'}
							<Bot class="text-muted-foreground size-4" />
						{:else}
							<Server class="text-muted-foreground size-4" />
						{/if}
						<h2 class="truncate font-medium">{instance.name}</h2>
						<Badge variant={instance.status === 'ok' ? 'secondary' : 'outline'} class="ml-auto">
							{statusCopy[instance.status]}
						</Badge>
					</div>
					{#if instance.version}
						<p class="text-muted-foreground text-xs">Hermes {instance.version}</p>
					{/if}
					{#if instance.profiles.length > 0}
						<p class="text-muted-foreground text-xs">
							Profiles: {instance.profiles.join(', ')}
						</p>
					{/if}
					{#if instance.platforms.length > 0}
						<div class="flex flex-wrap gap-1">
							{#each instance.platforms as platform (platform)}
								<Badge variant="outline">{sourceLabel(platform)}</Badge>
							{/each}
						</div>
					{/if}
				</article>
			{/each}
			{#if !hasByo && SHIPPED.bringYourOwnHermes}
				<article
					class="border-border/60 flex flex-col justify-center gap-2 rounded-lg border border-dashed p-4"
				>
					<p class="text-sm font-medium">Run Hermes on your own server?</p>
					<p class="text-muted-foreground text-xs">
						Link it to see its Telegram, Discord and scheduled sessions here, across every profile.
					</p>

					<a class="text-primary text-sm underline" href={resolve('settings/hermes')}
						>Link your Hermes</a
					>
				</article>
			{/if}
		</section>

		<section class="mt-6 flex flex-col gap-3">
			<div class="flex flex-wrap items-end gap-3">
				<label class="flex flex-col gap-1 text-xs">
					<span class="text-muted-foreground">Agent</span>
					<select
						class="border-input bg-background rounded-lg border px-2 py-1.5 text-sm"
						bind:value={instanceFilter}
						onchange={() => void applyFilters()}
					>
						<option value="">All</option>
						{#each instances as instance (instance.id)}
							<option value={instance.id}>{instance.name}</option>
						{/each}
					</select>
				</label>
				{#if profiles.length > 0}
					<label class="flex flex-col gap-1 text-xs">
						<span class="text-muted-foreground">Profile</span>
						<select
							class="border-input bg-background rounded-lg border px-2 py-1.5 text-sm"
							bind:value={profileFilter}
							onchange={() => void applyFilters()}
						>
							<option value="">All</option>
							{#each profiles as profile (profile)}
								<option value={profile}>{profile}</option>
							{/each}
						</select>
					</label>
				{/if}
				<label class="flex flex-col gap-1 text-xs">
					<span class="text-muted-foreground">Where</span>
					<select
						class="border-input bg-background rounded-lg border px-2 py-1.5 text-sm"
						bind:value={sourceFilter}
						onchange={() => void applyFilters()}
					>
						<option value="">Anywhere</option>
						{#each sources as source (source)}
							<option value={source}>{sourceLabel(source)}</option>
						{/each}
					</select>
				</label>
				<div class="flex items-center gap-2 pb-1.5 text-sm">
					<Switch
						id="live-only"
						bind:checked={liveOnly}
						onCheckedChange={() => void applyFilters()}
					/>
					<label for="live-only">Live now{liveCount > 0 ? ` (${liveCount})` : ''}</label>
				</div>
			</div>

			{#each instanceErrors as failure (failure.instanceID)}
				<p class="text-sm text-amber-600" role="status">
					{instanceName(failure.instanceID)}: {failure.message}
				</p>
			{/each}

			{#if sessions.length === 0}
				<p class="text-muted-foreground text-sm">No sessions match.</p>
			{:else}
				<ul class="flex flex-col divide-y rounded-lg border">
					{#each sessions as s (`${s.instanceID}:${s.profile ?? ''}:${s.id}`)}
						<li>
							<a
								href="{resolve(
									`agents/${encodeURIComponent(s.instanceID)}/${encodeURIComponent(s.id)}`
								)}{s.profile ? `?profile=${encodeURIComponent(s.profile)}` : ''}"
								class="hover:bg-muted/40 flex flex-col gap-1 p-3 sm:flex-row sm:items-center sm:gap-4"
							>
								<div class="flex min-w-0 flex-1 items-center gap-2">
									{#if s.isActive}
										<span class="size-2 shrink-0 rounded-full bg-emerald-500" aria-label="Live"
										></span>
									{/if}
									<span class="truncate font-medium">{s.title ?? 'Untitled session'}</span>
								</div>
								<div class="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
									<Badge variant="outline">{sourceLabel(s.source)}</Badge>
									<span>{instanceName(s.instanceID)}{s.profile ? ` · ${s.profile}` : ''}</span>
									{#if s.messageCount != null}<span>{s.messageCount} messages</span>{/if}
									<span>{formatRelativeTime(s.lastActiveAt)}</span>
								</div>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</StatePanel>
</div>
