<script lang="ts">
	/**
	 * The daily brief on `/today/brief`: the server's cards in its order, each
	 * with a why line and 👍 / 👎 / dismiss, then the end note. A brief has an
	 * end on purpose — "That's it for today."
	 *
	 * Bodies are light markdown and go through the chat renderer, which
	 * sanitises (`MarkdownContent`), the same as skill outputs on `/today`.
	 * The open-loops card swaps its text for the commitments it names, each
	 * with Done / Drop, once the open list has loaded; until then, or if that
	 * read fails, it shows its text like any other card.
	 */
	import { resolve } from '$app/paths';
	import { ThumbsDown, ThumbsUp, X } from '@lucide/svelte';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		BRIEF_EMPTY,
		cardCommitments,
		cardKind,
		formatDue,
		refMemoryId,
		type BriefCard
	} from '#lib/brief/brief.js';
	import type { BriefState } from '#lib/brief/brief-state.svelte.js';

	interface Props {
		brief: BriefState;
		locale?: string;
		/** Opens "See all" commitments. */
		onseeall: () => void;
	}

	let { brief, locale, onseeall }: Props = $props();

	function memoryLinks(card: BriefCard) {
		const ids = [...new Set(card.refs.map(refMemoryId).filter((id): id is string => id !== null))];
		return ids.map((id, index) => ({
			id,
			href: resolve(`memories?memory=${encodeURIComponent(id)}`),
			label: ids.length === 1 ? 'Open memory' : `Open memory ${index + 1}`
		}));
	}

	const reactionClass = 'data-[pressed=true]:bg-primary/15 data-[pressed=true]:text-primary';
</script>

{#if brief.status === 'loading'}
	<p class="text-muted-foreground text-sm">Loading your brief…</p>
{:else if brief.status === 'failed'}
	<p class="text-muted-foreground text-sm">Couldn't load your brief.</p>
{:else if !brief.brief}
	<p class="text-muted-foreground border-border/70 rounded-lg border p-4 text-sm">
		{BRIEF_EMPTY}
	</p>
{:else}
	<ol class="flex flex-col gap-3" aria-label="Brief cards">
		{#each brief.cards as card (card.id)}
			{@const kind = cardKind(card.kind)}
			{@const reaction = brief.reactions[card.id]}
			{@const commitments =
				kind === 'openLoops' ? cardCommitments(card, brief.openCommitments) : []}
			{@const links = memoryLinks(card)}
			<li>
				<article
					class="border-border/70 bg-card/40 rounded-lg border p-4"
					data-kind={kind}
					aria-labelledby="brief-card-{card.id}"
				>
					<div class="flex items-start justify-between gap-2">
						<h2 id="brief-card-{card.id}" class="font-medium">{card.title}</h2>
						<Button
							variant="ghost"
							size="icon-sm"
							class="text-muted-foreground -mt-1 -mr-1 shrink-0"
							aria-label="Dismiss {card.title}"
							onclick={() => void brief.react(card.id, 'dismiss')}
						>
							<X class="size-4" aria-hidden="true" />
						</Button>
					</div>

					{#if commitments.length > 0}
						<ul class="mt-3 flex flex-col gap-2" aria-label="Open loops">
							{#each commitments as item (item.id)}
								{@const due = formatDue(item.dueAt, locale)}
								<li
									class="border-border/60 flex flex-col gap-2 rounded-md border p-2.5 sm:flex-row sm:items-center sm:justify-between"
								>
									<div class="flex min-w-0 flex-col gap-0.5">
										<p class="text-sm">{item.text}</p>
										{#if due}
											<p class="text-muted-foreground text-xs">{due}</p>
										{/if}
									</div>
									<div
										class="flex shrink-0 items-center gap-1.5"
										role="group"
										aria-label={item.text}
									>
										<Button size="sm" onclick={() => void brief.closeCommitment(item.id, 'done')}>
											Done
										</Button>
										<Button
											size="sm"
											variant="outline"
											onclick={() => void brief.closeCommitment(item.id, 'dropped')}
										>
											Drop
										</Button>
									</div>
								</li>
							{/each}
						</ul>
					{:else if card.body}
						<div class="mt-2">
							<MarkdownContent source={card.body} finalized />
						</div>
					{/if}

					{#if card.why}
						<p class="text-muted-foreground mt-3 text-xs">{card.why}</p>
					{/if}

					<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
						<div class="flex flex-wrap items-center gap-3 text-xs">
							{#each links as link (link.id)}
								<a href={link.href} class="text-primary hover:underline">{link.label}</a>
							{/each}
							{#if kind === 'openLoops'}
								<button type="button" class="text-primary hover:underline" onclick={onseeall}>
									See all
								</button>
							{/if}
						</div>
						<div class="flex items-center gap-1" role="group" aria-label="Feedback on {card.title}">
							<Button
								variant="ghost"
								size="icon-sm"
								class={reactionClass}
								data-pressed={reaction === 'up'}
								aria-pressed={reaction === 'up'}
								aria-label="Helpful"
								onclick={() => void brief.react(card.id, 'up')}
							>
								<ThumbsUp class="size-3.5" aria-hidden="true" />
							</Button>
							<Button
								variant="ghost"
								size="icon-sm"
								class={reactionClass}
								data-pressed={reaction === 'down'}
								aria-pressed={reaction === 'down'}
								aria-label="Not helpful"
								onclick={() => void brief.react(card.id, 'down')}
							>
								<ThumbsDown class="size-3.5" aria-hidden="true" />
							</Button>
						</div>
					</div>
				</article>
			</li>
		{/each}
	</ol>
	<p class="text-muted-foreground py-2 text-center text-sm">{brief.brief.endNote}</p>
{/if}
