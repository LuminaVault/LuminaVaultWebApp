<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { createParallelPlaygroundViewModel } from '$lib/parallel/parallel-playground-view-model.svelte';
	import {
		ArrowLeft,
		CheckCircle2,
		CircleDashed,
		Play,
		Save,
		Square,
		Trash2
	} from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	const vm = createParallelPlaygroundViewModel();
	let presetName = $state('');
	let compareRound = $state<'latest' | 'all'>('latest');

	onMount(() => void vm.load());

	const visibleOutputs = $derived(
		vm.outputs.filter(
			(output) =>
				output.stage !== 'synthesis' &&
				(compareRound === 'all' ||
					output.stage !== 'answer' ||
					!vm.outputs.some(
						(candidate) =>
							candidate.participantID === output.participantID && candidate.stage === 'revision'
					))
		)
	);

	function dollars(micros: number): string {
		return (micros / 1_000_000).toLocaleString(undefined, {
			style: 'currency',
			currency: 'USD',
			maximumFractionDigits: 4
		});
	}

	async function savePreset() {
		await vm.savePreset(presetName);
		presetName = '';
		toast.success('Synthesis prompt saved.');
	}
</script>

<div class="mx-auto flex max-w-[96rem] flex-col gap-6 pb-16">
	<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
		<div>
			<a
				href="/router"
				class="text-muted-foreground hover:text-primary mb-4 inline-flex items-center gap-1 text-xs"
			>
				<ArrowLeft class="size-3.5" /> Router dashboard
			</a>
			<p class="text-primary text-xs font-semibold uppercase tracking-[0.22em]">
				Multi-Model Playground
			</p>
			<h1 class="mt-2 text-3xl font-semibold tracking-tight lv-display">
				Ask once. Compare every mind.
			</h1>
			<p class="text-muted-foreground mt-2 max-w-2xl text-sm">
				Run two to four models in parallel, watch their answers arrive, then let Cerberus synthesize
				the strongest result.
			</p>
		</div>
		<div class="flex items-center gap-2">
			<span class="border-border bg-card/60 rounded-full border px-3 py-1.5 text-xs">
				Input estimate {dollars(vm.estimatedInputCostMicros)}
			</span>
			{#if vm.running}
				<Button variant="outline" class="gap-2" onclick={() => vm.cancel()}
					><Square class="size-4" />Stop</Button
				>
			{:else}
				<Button class="gap-2" disabled={!vm.canRun} onclick={() => void vm.run()}
					><Play class="size-4" />Run models</Button
				>
			{/if}
		</div>
	</header>

	{#if vm.error}
		<p
			class="border-destructive/30 bg-destructive/10 text-destructive rounded-xl border p-3 text-sm"
			role="alert"
		>
			{vm.error}
		</p>
	{/if}

	<div class="grid gap-5 xl:grid-cols-[21rem_minmax(0,1fr)_18rem]">
		<aside class="border-border bg-card/55 h-fit rounded-2xl border p-4 xl:sticky xl:top-5">
			<h2 class="font-semibold">Execution setup</h2>
			<label
				class="mt-4 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
				for="strategy">Strategy</label
			>
			<select
				id="strategy"
				class="border-input bg-background mt-2 w-full rounded-xl border px-3 py-2 text-sm"
				bind:value={vm.strategy}
				disabled={vm.running}
			>
				<option value="auto">Auto</option>
				<option value="bestOfN">Best of N</option>
				<option value="debate">Debate</option>
				<option value="consensus">Consensus</option>
				<option value="specialist">Specialists</option>
			</select>

			<label
				class="mt-4 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
				for="space">Grounding</label
			>
			<select
				id="space"
				class="border-input bg-background mt-2 w-full rounded-xl border px-3 py-2 text-sm"
				bind:value={vm.selectedSpaceId}
				disabled={vm.running}
			>
				<option value="">No Space grounding</option>
				{#each vm.spaces as space (space.id)}<option value={space.id}>{space.name}</option>{/each}
			</select>

			<p class="mt-5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
				Models · {vm.selectedModelIds.length}/4
			</p>
			<div class="mt-2 flex flex-col gap-2">
				{#each vm.catalog?.models ?? [] as model (`${model.provider}:${model.model}`)}
					<label
						class="border-border hover:border-primary/40 flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm"
					>
						<input
							type="checkbox"
							class="accent-primary mt-0.5 size-4"
							checked={vm.selectedModelIds.includes(`${model.provider}:${model.model}`)}
							disabled={vm.running}
							onchange={() => vm.toggleModel(`${model.provider}:${model.model}`)}
						/>
						<span class="min-w-0"
							><span class="block truncate font-medium">{model.displayName}</span><span
								class="text-muted-foreground block truncate text-xs"
								>{model.provider} · {model.defaultLatencyMs} ms</span
							></span
						>
					</label>
				{/each}
			</div>

			<label
				class="mt-5 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
				for="synthesizer">Synthesizer</label
			>
			<select
				id="synthesizer"
				class="border-input bg-background mt-2 w-full rounded-xl border px-3 py-2 text-sm"
				bind:value={vm.synthesisModelId}
				disabled={vm.running}
			>
				{#each vm.catalog?.models ?? [] as model (`synth-${model.provider}:${model.model}`)}
					<option value={`${model.provider}:${model.model}`}>{model.displayName}</option>
				{/each}
			</select>
		</aside>

		<main class="min-w-0 space-y-5">
			<section class="border-border bg-card/55 rounded-2xl border p-5">
				<label class="text-sm font-semibold" for="prompt">Prompt</label>
				<textarea
					id="prompt"
					class="border-input bg-background focus-visible:ring-primary/30 mt-3 min-h-36 w-full resize-y rounded-xl border p-4 text-sm leading-relaxed outline-none focus-visible:ring-2"
					placeholder="Ask a question worth seeing from several perspectives…"
					bind:value={vm.prompt}
					disabled={vm.running}></textarea>
			</section>

			{#if vm.synthesizedAnswer || vm.running}
				<section class="border-primary/35 bg-primary/5 rounded-2xl border p-5">
					<div class="flex items-center justify-between gap-3">
						<div>
							<p class="text-primary text-xs font-semibold uppercase tracking-wider">
								Synthesized answer
							</p>
							<p class="text-muted-foreground mt-1 text-xs">
								{vm.status ?? 'running'} · {vm.strategy}
							</p>
						</div>
						{#if vm.running}<CircleDashed
								class="text-primary size-5 animate-spin"
							/>{:else}<CheckCircle2 class="text-primary size-5" />{/if}
					</div>
					{#if vm.synthesizedAnswer}<p class="mt-5 whitespace-pre-wrap text-sm leading-7">
							{vm.synthesizedAnswer}
						</p>{:else}<p class="text-muted-foreground mt-5 animate-pulse text-sm">
							Waiting for the model perspectives…
						</p>{/if}
				</section>
			{/if}

			{#if visibleOutputs.length > 0}
				<section>
					<div class="mb-3 flex items-center justify-between">
						<div>
							<h2 class="font-semibold">Model comparison</h2>
							<p class="text-muted-foreground text-xs">
								Candidate text is isolated as untrusted evidence before synthesis.
							</p>
						</div>
						{#if vm.strategy === 'debate'}<select
								class="border-input bg-background rounded-lg border px-2 py-1 text-xs"
								bind:value={compareRound}
								><option value="latest">Revisions</option><option value="all">All rounds</option
								></select
							>{/if}
					</div>
					<div class="grid gap-4 md:grid-cols-2">
						{#each visibleOutputs as output (output.id)}
							<article class="border-border bg-card/55 min-w-0 rounded-2xl border p-5">
								<header class="flex items-start justify-between gap-3">
									<div class="min-w-0">
										<h3 class="truncate font-semibold">{output.role}</h3>
										<p class="text-muted-foreground truncate text-xs">
											{output.provider} · {output.model} · round {output.round}
										</p>
									</div>
									<span class="bg-muted rounded-full px-2 py-1 text-[10px] uppercase"
										>{output.status}</span
									>
								</header>
								{#if output.content}<p class="mt-5 whitespace-pre-wrap text-sm leading-6">
										{output.content}
									</p>{:else}<p class="text-muted-foreground mt-5 animate-pulse text-sm">
										Waiting for first token…
									</p>{/if}
							</article>
						{/each}
					</div>
				</section>
			{/if}
		</main>

		<aside class="space-y-5">
			<section class="border-border bg-card/55 rounded-2xl border p-4">
				<h2 class="font-semibold">Synthesis prompt</h2>
				<select
					class="border-input bg-background mt-3 w-full rounded-xl border px-3 py-2 text-sm"
					value={vm.selectedPresetId}
					onchange={(event) => vm.applyPreset(event.currentTarget.value)}
				>
					<option value="">Custom for this run</option>
					{#each vm.presets as preset (preset.id)}<option value={preset.id}>{preset.name}</option
						>{/each}
				</select>
				<textarea
					class="border-input bg-background mt-3 min-h-28 w-full rounded-xl border p-3 text-sm"
					placeholder="Optional preferences for the final answer…"
					bind:value={vm.synthesisPrompt}
					maxlength="4000"></textarea>
				<div class="mt-3 flex gap-2">
					<Input placeholder="Preset name" bind:value={presetName} /><Button
						variant="outline"
						size="icon"
						aria-label="Save synthesis preset"
						disabled={!presetName.trim() || !vm.synthesisPrompt.trim()}
						onclick={() => void savePreset()}><Save class="size-4" /></Button
					>
				</div>
			</section>

			<section class="border-border bg-card/55 rounded-2xl border p-4">
				<h2 class="font-semibold">Recent runs</h2>
				<div class="mt-3 flex max-h-[34rem] flex-col gap-2 overflow-y-auto">
					{#each vm.history as execution (execution.id)}
						<div class="border-border hover:border-primary/35 group rounded-xl border p-3">
							<button
								type="button"
								class="w-full text-left"
								onclick={() => void vm.openHistory(execution.id)}
								><span class="line-clamp-2 text-sm"
									>{execution.promptPreview || 'Conversation execution'}</span
								><span class="text-muted-foreground mt-1 block text-xs"
									>{execution.strategy} · {execution.status}</span
								></button
							>
							<button
								type="button"
								class="text-muted-foreground hover:text-destructive mt-2 inline-flex items-center gap-1 text-xs"
								onclick={() => void vm.deleteHistory(execution.id)}
								><Trash2 class="size-3" />Delete</button
							>
						</div>
					{/each}
				</div>
			</section>
		</aside>
	</div>
</div>
