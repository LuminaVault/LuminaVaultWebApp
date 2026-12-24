<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import {
		createRoom,
		listRoomCandidates,
		listRooms,
		type AgentRoom,
		type AgentRoomCandidate
	} from '#lib/api/agent-rooms.js';
	import { formatRelativeTime, friendlyLoadError } from '#lib/dashboard/format.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { ArrowLeft, Plus } from '@lucide/svelte';

	interface Seat {
		candidate: AgentRoomCandidate;
		selected: boolean;
		answersEverything: boolean;
	}

	let rooms = $state<AgentRoom[]>([]);
	let seats = $state<Seat[]>([]);
	let title = $state('');
	let loading = $state(true);
	let creating = $state(false);
	let error = $state<string | null>(null);
	let formError = $state<string | null>(null);

	const selectedCount = $derived(seats.filter((s) => s.selected).length);

	async function load() {
		loading = true;
		error = null;
		try {
			const [list, candidates] = await Promise.all([
				listRooms(session.api),
				listRoomCandidates(session.api)
			]);
			rooms = list.rooms;
			seats = candidates.candidates.map((candidate) => ({
				candidate,
				selected: false,
				answersEverything: false
			}));
		} catch (err) {
			error = friendlyLoadError(err, 'Could not load your rooms.');
		} finally {
			loading = false;
		}
	}

	async function create() {
		formError = null;
		if (!title.trim()) {
			formError = 'Give the room a name.';
			return;
		}
		const members = seats
			.filter((s) => s.selected)
			.map((s) => ({
				instanceID: s.candidate.instanceID,
				profile: s.candidate.profile,
				respondMode: s.answersEverything ? ('every_human_message' as const) : ('mention' as const)
			}));
		if (members.length === 0) {
			formError = 'Pick at least one agent.';
			return;
		}
		creating = true;
		try {
			const created = await createRoom(session.api, { title: title.trim(), members });
			await goto(resolve(`agents/rooms/${created.room.id}`));
		} catch (err) {
			formError = friendlyLoadError(err, 'Could not create the room.');
		} finally {
			creating = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-6 pb-12">
	<PageHeader
		title="Rooms"
		description="Put several of your agents in one thread. Write @name to hand a turn to an agent; they can hand it to each other."
	>
		<a href={resolve('agents')} class="text-muted-foreground flex items-center gap-1 text-sm"
			><ArrowLeft class="size-3.5" />Agents</a
		>
	</PageHeader>

	<StatePanel {loading} {error} onRetry={() => void load()}>
		<SettingsSection title="New room">
			<div class="flex flex-col gap-3">
				<Input
					bind:value={title}
					placeholder="Trip planning, weekly review…"
					aria-label="Room name"
				/>
				{#if seats.length === 0}
					<p class="text-muted-foreground text-sm">
						No agents to seat yet. Add a persona in Settings → Profiles, or link your Hermes.
					</p>
				{:else}
					<ul class="flex flex-col gap-2">
						{#each seats as seat, index (`${seat.candidate.instanceID}:${seat.candidate.profile ?? ''}`)}
							<li class="flex flex-wrap items-center gap-3 rounded-lg border p-3">
								<label class="flex min-w-0 flex-1 items-center gap-2 text-sm">
									<input type="checkbox" bind:checked={seats[index].selected} />
									<span class="truncate font-medium">{seat.candidate.displayName}</span>
									<span class="text-muted-foreground font-mono text-xs"
										>@{seat.candidate.suggestedHandle}</span
									>
								</label>
								<div class="flex items-center gap-2 text-xs">
									<Switch
										id="every-{index}"
										bind:checked={seats[index].answersEverything}
										disabled={!seat.selected}
									/>
									<label for="every-{index}" class="text-muted-foreground"
										>Answers every message</label
									>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
				{#if formError}<p class="text-sm text-red-500">{formError}</p>{/if}
				<Button
					class="gap-1 self-start"
					disabled={creating || selectedCount === 0}
					onclick={() => void create()}
				>
					<Plus class="size-3.5" /> Create room
				</Button>
			</div>
		</SettingsSection>

		<section class="mt-6 flex flex-col gap-2">
			<h2 class="text-sm font-medium">Your rooms</h2>
			{#if rooms.length === 0}
				<p class="text-muted-foreground text-sm">No rooms yet.</p>
			{:else}
				<ul class="flex flex-col divide-y rounded-lg border">
					{#each rooms as room (room.id)}
						<li>
							<a
								href={resolve(`agents/rooms/${room.id}`)}
								class="hover:bg-muted/40 flex flex-col gap-1 p-3 sm:flex-row sm:items-center sm:gap-4"
							>
								<span class="flex-1 truncate font-medium">{room.title}</span>
								<div class="flex flex-wrap items-center gap-1">
									{#each room.members as member (member.id)}
										<Badge variant="outline">@{member.handle}</Badge>
									{/each}
								</div>
								<span class="text-muted-foreground text-xs"
									>{formatRelativeTime(room.updatedAt ?? room.createdAt)}</span
								>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</StatePanel>
</div>
