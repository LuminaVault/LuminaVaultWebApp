<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import { allCommands, filterCommands, type Command } from '#lib/command/commands.js';
	import { navFeatureOn } from '#lib/community/community.svelte.js';
	import { installApp } from '#lib/settings/install-app.svelte.js';
	import { Search } from '@lucide/svelte';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	let query = $state('');
	let highlighted = $state(0);
	let input = $state<HTMLInputElement | null>(null);

	// The tables it reads are module constants; only a server switch (the
	// Community board) or running installed can change it, so it rebuilds when
	// those do and not per keystroke.
	const commands = $derived(allCommands(navFeatureOn, installApp.runningInstalled));
	const results = $derived(filterCommands(commands, query));

	// Any change to the list can leave the cursor past the end, which would
	// make Enter do nothing with a row visibly selected.
	$effect(() => {
		if (highlighted >= results.length) highlighted = Math.max(0, results.length - 1);
	});

	$effect(() => {
		if (open) {
			query = '';
			highlighted = 0;
			// Focus after the dialog paints, or the caret lands nowhere.
			queueMicrotask(() => input?.focus());
		}
	});

	function run(command: Command | undefined) {
		if (!command) return;
		open = false;
		void goto(resolveRoute(command.href));
	}

	function onKeydown(event: KeyboardEvent) {
		switch (event.key) {
			case 'ArrowDown':
				event.preventDefault();
				highlighted = results.length === 0 ? 0 : (highlighted + 1) % results.length;
				break;
			case 'ArrowUp':
				event.preventDefault();
				highlighted =
					results.length === 0 ? 0 : (highlighted - 1 + results.length) % results.length;
				break;
			case 'Enter':
				event.preventDefault();
				run(results[highlighted]);
				break;
			case 'Escape':
				event.preventDefault();
				open = false;
				break;
		}
	}
</script>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh] backdrop-blur-sm"
		onclick={(event) => {
			if (event.target === event.currentTarget) open = false;
		}}
	>
		<div
			class="border-border bg-background w-full max-w-lg overflow-hidden rounded-xl border shadow-2xl"
			role="dialog"
			aria-modal="true"
			aria-label="Command palette"
		>
			<div class="border-border/60 flex items-center gap-2 border-b px-3 py-2.5">
				<Search class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
				<input
					bind:this={input}
					bind:value={query}
					onkeydown={onKeydown}
					class="min-w-0 flex-1 bg-transparent text-sm outline-none"
					placeholder="Go to…"
					aria-label="Search commands"
					aria-controls="command-results"
					autocomplete="off"
				/>
				<kbd class="text-muted-foreground text-[0.65rem]">esc</kbd>
			</div>

			<ul id="command-results" class="max-h-80 overflow-y-auto py-1">
				{#each results as command, index (command.id)}
					<li>
						<button
							type="button"
							class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm"
							class:bg-muted={index === highlighted}
							onmouseenter={() => (highlighted = index)}
							onclick={() => run(command)}
						>
							{#if command.icon}
								{@const Icon = command.icon}
								<Icon class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
							{/if}
							<span class="truncate">{command.label}</span>
							<span class="text-muted-foreground ml-auto shrink-0 truncate text-[0.7rem]">
								{command.group}
							</span>
						</button>
					</li>
				{/each}

				{#if results.length === 0}
					<li class="text-muted-foreground px-3 py-3 text-sm">Nothing matches that.</li>
				{/if}
			</ul>
		</div>
	</div>
{/if}
