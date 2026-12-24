<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { getAgentSessionMessages, toolCallNames, type AgentMessage } from '#lib/api/agents.js';
	import { friendlyLoadError } from '#lib/dashboard/format.js';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { ArrowLeft, RefreshCw, Wrench } from '@lucide/svelte';

	const instance = $derived(page.params.instance ?? '');
	const sessionID = $derived(page.params.session ?? '');
	const profile = $derived(page.url.searchParams.get('profile'));

	let messages = $state<AgentMessage[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	// Tool results can be long; collapsed until asked for.
	let expanded = $state<Record<number, boolean>>({});

	async function load() {
		if (!instance || !sessionID) return;
		loading = true;
		error = null;
		try {
			const response = await getAgentSessionMessages(session.api, instance, sessionID, profile);
			messages = response.messages;
		} catch (err) {
			error = friendlyLoadError(err, 'Could not load this session.');
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void instance;
		void sessionID;
		void profile;
		void load();
	});

	const roleStyle: Record<string, string> = {
		user: 'bg-primary/10',
		assistant: 'bg-card/60',
		tool: 'bg-muted/40 font-mono text-xs',
		system: 'bg-muted/20 text-muted-foreground text-xs'
	};

	function time(iso: string | null | undefined): string {
		return iso ? new Date(iso).toLocaleString() : '';
	}

	setPageTitle(() => (profile ? `${profile} session` : 'Session'));
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-12">
	<header class="flex items-center gap-3">
		<a href={resolve('agents')} aria-label="Back to Agents" class="hover:bg-muted rounded-lg p-2"
			><ArrowLeft class="size-4" /></a
		>

		<div class="min-w-0 flex-1">
			<p class="truncate font-mono text-xs">{sessionID}</p>
			<p class="text-muted-foreground text-xs">
				{instance === 'central' ? 'LuminaVault agent' : 'Your Hermes'}{profile
					? ` · ${profile}`
					: ''} · {messages.length} messages
			</p>
		</div>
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
	</header>

	<StatePanel
		{loading}
		{error}
		empty={messages.length === 0}
		emptyTitle="No messages yet"
		onRetry={() => void load()}
	>
		<ol class="flex flex-col gap-2">
			{#each messages as message, index (index)}
				{@const tools = toolCallNames(message.toolCalls)}
				<li class="rounded-lg border p-3 {roleStyle[message.role] ?? ''}">
					<div class="text-muted-foreground mb-1 flex items-center gap-2 text-xs">
						<span class="font-medium capitalize">{message.role}</span>
						{#if message.toolName}<Badge variant="outline">{message.toolName}</Badge>{/if}
						<span class="ml-auto">{time(message.createdAt)}</span>
					</div>
					{#if tools.length > 0}
						<div class="mb-1 flex flex-wrap items-center gap-1 text-xs">
							<Wrench class="size-3" />
							{#each tools as tool, toolIndex (toolIndex)}<Badge variant="secondary">{tool}</Badge
								>{/each}
						</div>
					{/if}
					{#if message.content}
						{#if message.role === 'tool' && message.content.length > 400 && !expanded[index]}
							<pre class="whitespace-pre-wrap break-words">{message.content.slice(0, 400)}…</pre>
							<button
								class="text-primary mt-1 text-xs underline"
								onclick={() => (expanded[index] = true)}>Show all</button
							>
						{:else}
							<p class="whitespace-pre-wrap break-words">{message.content}</p>
						{/if}
					{/if}
				</li>
			{/each}
		</ol>
	</StatePanel>
</div>
