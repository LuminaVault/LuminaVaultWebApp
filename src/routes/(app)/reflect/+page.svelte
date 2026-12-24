<script lang="ts">
	import { resolve } from '$app/paths';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { REFLECTION_SKILLS, canRun, type ReflectionSkill } from '#lib/reflect/skills.js';
	import { session } from '#lib/stores/session.svelte.js';
	import type { components } from '#lib/types/generated/api.js';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft, Sparkles } from '@lucide/svelte';

	type SkillRunResponse = components['schemas']['SkillRunResponse'];

	let active = $state<ReflectionSkill | null>(null);
	let topic = $state('');
	let running = $state(false);
	let result = $state<SkillRunResponse | null>(null);

	function open(skill: ReflectionSkill) {
		active = skill;
		topic = '';
		result = null;
	}

	function back() {
		active = null;
		topic = '';
		result = null;
	}

	async function run() {
		const skill = active;
		if (!skill || running || !canRun(skill, topic)) return;
		running = true;
		result = null;
		try {
			result = await session.api.request<SkillRunResponse>(
				parityEndpoints.agent.skillRun(skill.name),
				{
					method: 'POST',
					body: {
						input: topic.trim() || undefined,
						// The server files the reflection itself and hands back
						// `savedPath`, so there is no second upload call to keep in
						// step with it.
						save: true
					}
				}
			);
			toast.success('Reflection saved to your vault.');
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'That reflection did not finish.');
		} finally {
			running = false;
		}
	}
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
	<PageHeader
		title="Reflect"
		description="Ask Lumina to look across everything you have saved and tell you something about it."
	/>

	{#if !active}
		<ul class="grid gap-3 sm:grid-cols-3">
			{#each REFLECTION_SKILLS as skill (skill.name)}
				<li>
					<button
						type="button"
						onclick={() => open(skill)}
						class="border-border/80 bg-card/40 hover:border-border hover:bg-card/70 flex h-full w-full flex-col gap-1 rounded-2xl border px-4 py-5 text-left transition-colors"
					>
						<span class="text-sm font-semibold">{skill.title}</span>
						<span class="text-muted-foreground text-sm">{skill.subtitle}</span>
					</button>
				</li>
			{/each}
		</ul>

		<p class="text-muted-foreground text-sm">
			Past reflections are saved to your vault and listed with every other skill output on

			<a class="underline hover:text-foreground" href={resolve('skills')}>Skills</a>

			.
		</p>
	{:else}
		<div class="flex items-center gap-2">
			<Button variant="ghost" size="icon-sm" onclick={back} aria-label="Back to reflections">
				<ArrowLeft class="size-4" />
			</Button>
			<div>
				<h2 class="text-lg font-semibold">{active.title}</h2>
				<p class="text-muted-foreground text-sm">{active.subtitle}</p>
			</div>
		</div>

		<form
			class="flex flex-col gap-3"
			onsubmit={(event) => {
				event.preventDefault();
				void run();
			}}
		>
			<Input bind:value={topic} placeholder={active.placeholder} aria-label="Topic" />
			<Button type="submit" class="gap-1.5 self-start" disabled={!canRun(active, topic) || running}>
				<Sparkles class="size-3.5" />
				{running ? 'Thinking…' : 'Reflect'}
			</Button>

			{#if active.topicRequired && topic.trim().length === 0}
				<!--
					Said up front rather than after a failed run: beliefs traces how a
					stance changed, which needs something to trace.
				-->
				<p class="text-muted-foreground text-sm">
					{active.title} needs a topic — it traces how your stance on something changed.
				</p>
			{/if}

			{#if running}
				<p class="text-muted-foreground text-sm" aria-live="polite">
					Reading across your vault. This one takes a moment.
				</p>
			{/if}
		</form>

		{#if result}
			<article class="border-border/80 bg-card/50 rounded-2xl border p-5">
				<MarkdownContent source={result.markdown} finalized />
				{#if result.savedPath}
					<p class="text-muted-foreground mt-4 text-sm">
						Saved to
						<a
							class="underline hover:text-foreground"
							href="{resolve('vault')}?path={encodeURIComponent(result.savedPath)}"
							>{result.savedPath}</a
						>
					</p>
				{/if}
			</article>
		{/if}
	{/if}
</div>
