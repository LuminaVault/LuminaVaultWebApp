<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import {
		chainEndCopy,
		deleteRoom,
		getRoom,
		mergeMessage,
		postRoomMessage,
		stopRoom,
		type AgentRoom,
		type AgentRoomMessage
	} from '#lib/api/agent-rooms.js';
	import { friendlyLoadError } from '#lib/dashboard/format.js';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft, CircleStop, Send, Trash2 } from '@lucide/svelte';

	const roomId = $derived(page.params.roomId ?? '');

	let room = $state<AgentRoom | null>(null);
	let messages = $state<AgentRoomMessage[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let draft = $state('');
	let running = $state(false);
	let thinking = $state<string | null>(null);
	let abort: AbortController | null = null;

	const handles = $derived(new Map((room?.members ?? []).map((m) => [m.id, m] as const)));
	const budgetUsed = $derived(
		room ? Math.min(100, Math.round((room.spentTokens / Math.max(1, room.tokenBudget)) * 100)) : 0
	);

	async function load(id: string) {
		loading = true;
		error = null;
		try {
			const detail = await getRoom(session.api, id);
			room = detail.room;
			messages = detail.messages;
		} catch (err) {
			error = friendlyLoadError(err, 'Could not open this room.');
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		const id = roomId;
		if (id) void load(id);
	});

	async function send() {
		const body = draft.trim();
		if (!body || running || !room) return;
		running = true;
		draft = '';
		abort = new AbortController();
		try {
			await postRoomMessage(
				session.api,
				room.id,
				body,
				(event) => {
					if (event.kind === 'thinking') {
						thinking = event.memberID ?? null;
					} else if (event.kind === 'message' && event.message) {
						messages = mergeMessage(messages, event.message);
						if (event.message.authorKind !== 'human') thinking = null;
					} else if (event.kind === 'done') {
						thinking = null;
						const note = chainEndCopy(event.reason);
						if (note && event.reason === 'budget') toast.message(note);
					}
				},
				abort.signal
			);
		} catch (err) {
			if (!abort?.signal.aborted) {
				toast.error(friendlyLoadError(err, 'The room could not finish that turn.'));
			}
		} finally {
			running = false;
			thinking = null;
			abort = null;
			// Pick up the spent budget and anything saved after a dropped stream.
			void load(roomId);
		}
	}

	async function stop() {
		if (!room) return;
		try {
			await stopRoom(session.api, room.id);
		} catch (err) {
			toast.error(friendlyLoadError(err, 'Could not stop the room.'));
		}
	}

	async function remove() {
		if (!room) return;
		try {
			await deleteRoom(session.api, room.id);
			await goto(resolve('agents/rooms'));
		} catch (err) {
			toast.error(friendlyLoadError(err, 'Could not delete the room.'));
		}
	}

	function mention(handle: string) {
		draft = `${draft}${draft && !draft.endsWith(' ') ? ' ' : ''}@${handle} `;
	}

	function author(message: AgentRoomMessage): string {
		if (message.authorKind === 'human') return 'You';
		if (message.authorKind === 'system') return 'Room';
		const member = message.memberID ? handles.get(message.memberID) : undefined;
		return member ? `${member.displayName} · @${member.handle}` : 'Agent';
	}

	onDestroy(() => abort?.abort());
	setPageTitle(() => room?.title);
</script>

<div class="mx-auto flex w-full h-full max-w-3xl flex-col gap-4 pb-6">
	<header class="flex flex-wrap items-center gap-3">
		<a
			href={resolve('agents/rooms')}
			aria-label="Back to rooms"
			class="hover:bg-muted rounded-lg p-2"><ArrowLeft class="size-4" /></a
		>
		<div class="min-w-0 flex-1">
			<h1 class="truncate font-medium">{room?.title ?? 'Room'}</h1>
			{#if room}
				<p class="text-muted-foreground text-xs">
					{room.spentTokens.toLocaleString()} of {room.tokenBudget.toLocaleString()} tokens used ({budgetUsed}%)
				</p>
			{/if}
		</div>
		{#if running}
			<Button variant="outline" size="sm" class="gap-1" onclick={() => void stop()}>
				<CircleStop class="size-3.5" /> Stop
			</Button>
		{/if}
		<Button variant="ghost" size="sm" aria-label="Delete room" onclick={() => void remove()}>
			<Trash2 class="size-3.5" />
		</Button>
	</header>

	{#if room}
		<div class="flex flex-wrap gap-1">
			{#each room.members as member (member.id)}
				<button onclick={() => mention(member.handle)} title="Mention {member.displayName}">
					<Badge variant={thinking === member.id ? 'secondary' : 'outline'}>
						@{member.handle}{member.respondMode === 'every_human_message' ? ' · always' : ''}
					</Badge>
				</button>
			{/each}
		</div>
	{/if}

	<StatePanel {loading} {error} onRetry={() => void load(roomId)}>
		<ol class="flex flex-1 flex-col gap-2">
			{#each messages as message (message.id)}
				<li
					class="rounded-lg border p-3 {message.authorKind === 'human'
						? 'bg-primary/10 ml-8'
						: message.authorKind === 'system'
							? 'text-muted-foreground border-dashed text-sm'
							: 'bg-card/60 mr-8'}"
				>
					<p class="text-muted-foreground mb-1 text-xs">{author(message)}</p>
					<p class="whitespace-pre-wrap break-words">{message.body}</p>
				</li>
			{/each}
			{#if thinking}
				<li class="text-muted-foreground animate-pulse text-sm">
					@{handles.get(thinking)?.handle ?? 'agent'} is thinking…
				</li>
			{/if}
		</ol>
	</StatePanel>

	<form
		class="flex items-end gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void send();
		}}
	>
		<textarea
			class="border-input bg-background min-h-16 flex-1 rounded-lg border p-2 text-sm"
			bind:value={draft}
			placeholder="Write to the room. @name hands the turn to an agent."
			aria-label="Message"
			disabled={running}
			onkeydown={(event) => {
				if (event.key === 'Enter' && !event.shiftKey) {
					event.preventDefault();
					void send();
				}
			}}></textarea>
		<Button type="submit" disabled={running || !draft.trim()} class="gap-1">
			<Send class="size-3.5" /> Send
		</Button>
	</form>
</div>
