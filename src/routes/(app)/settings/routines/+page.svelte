<script lang="ts">
	import { onMount } from 'svelte';
	import { pageChrome } from '#lib/navigation/page-chrome.svelte.js';

	pageChrome.title = 'Routines';

	const STORAGE_KEY = 'lv-routines-v1';

	type RoutineState = {
		morningBrief: boolean;
		weeklyReview: boolean;
	};

	let state = $state<RoutineState>({
		morningBrief: false,
		weeklyReview: false
	});

	onMount(() => {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as Partial<RoutineState>;
				state = {
					morningBrief: Boolean(parsed.morningBrief),
					weeklyReview: Boolean(parsed.weeklyReview)
				};
			}
		} catch {
			// Default to paused routines when storage is unavailable.
		}
	});

	function persist() {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
		} catch {
			// Non-fatal.
		}
	}

	function toggle(key: keyof RoutineState) {
		state[key] = !state[key];
		persist();
	}
</script>

<div class="flex max-w-2xl flex-col gap-6">
	<div>
		<h2 class="text-base font-semibold tracking-tight">Routines</h2>
		<p class="text-muted-foreground mt-1 text-sm">
			Optional, quiet check-ins. Both routines are paused by default and only surface when you have
			real notes or tasks to review.
		</p>
	</div>

	<div class="border-border divide-border divide-y rounded-[10px] border bg-card">
		<div class="flex items-start justify-between gap-4 p-4">
			<div>
				<p class="text-sm font-medium">Morning brief</p>
				<p class="text-muted-foreground mt-0.5 text-xs">
					A short summary of today's note, open tasks, and due reminders. Skipped on quiet days.
				</p>
			</div>
			<button
				type="button"
				role="switch"
				aria-checked={state.morningBrief}
				aria-label="Enable Morning brief"
				onclick={() => toggle('morningBrief')}
				class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border transition-colors {state.morningBrief
					? 'bg-primary'
					: 'bg-muted'}"
			>
				<span
					class="inline-block size-4 rounded-full bg-background transition-transform {state.morningBrief
						? 'translate-x-5'
						: 'translate-x-1'}"
				></span>
			</button>
		</div>

		<div class="flex items-start justify-between gap-4 p-4">
			<div>
				<p class="text-sm font-medium">Weekly review</p>
				<p class="text-muted-foreground mt-0.5 text-xs">
					Surfaces unlinked drafts from this week and overdue reminders in one calm list.
				</p>
			</div>
			<button
				type="button"
				role="switch"
				aria-checked={state.weeklyReview}
				aria-label="Enable Weekly review"
				onclick={() => toggle('weeklyReview')}
				class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border transition-colors {state.weeklyReview
					? 'bg-primary'
					: 'bg-muted'}"
			>
				<span
					class="inline-block size-4 rounded-full bg-background transition-transform {state.weeklyReview
						? 'translate-x-5'
						: 'translate-x-1'}"
				></span>
			</button>
		</div>
	</div>

	<p class="text-muted-foreground text-xs">
		Note: Inbound email-to-note forwarding and external dev/monitoring agents stay decoupled from
		your primary workspace. Scoped MCP integrations live under Settings → Integrations.
	</p>
</div>
