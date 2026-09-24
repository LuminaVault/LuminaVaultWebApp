<script lang="ts">
	import { session } from '#lib/stores/session.svelte.js';
	import { listHermesArtifacts, type HermesArtifact } from '#lib/api/hermes-artifacts.js';
	import type { PreviewStore } from '#lib/chat/preview-store.svelte.js';
	import { FileText, Image as ImageIcon, Link as LinkIcon } from '@lucide/svelte';

	let { sessionID, store }: { sessionID: string | null; store: PreviewStore } = $props();

	let artifacts = $state<HermesArtifact[]>([]);

	// Artifacts are keyed by Hermes session, not conversation, so this is
	// empty until a turn escalates and a run exists. That is correct, not a
	// gap: a conversation that never ran an agent produced no artifacts.
	$effect(() => {
		const wanted = sessionID;
		if (!wanted) {
			artifacts = [];
			return;
		}
		listHermesArtifacts(session.api, { sessionID: wanted, limit: 12 })
			.then((response) => {
				if (wanted !== sessionID) return;
				artifacts = response.artifacts;
			})
			.catch(() => {
				// A missing strip is a small loss next to an error banner over
				// a conversation that otherwise worked.
				if (wanted === sessionID) artifacts = [];
			});
	});
</script>

{#if artifacts.length > 0}
	<section aria-label="Artifacts from this turn">
		<ul class="flex flex-wrap gap-2">
			{#each artifacts as artifact (artifact.id)}
				<li>
					<!-- Click only. A tool producing a file offers a preview; it
					     never opens the rail on the reader's behalf. -->
					<button
						type="button"
						class="border-border/60 hover:bg-muted/40 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
						onclick={() => store.open({ kind: 'artifact', id: artifact.id })}
					>
						{#if artifact.kind === 'image'}
							<ImageIcon class="text-muted-foreground size-3" aria-hidden="true" />
						{:else if artifact.kind === 'link'}
							<LinkIcon class="text-muted-foreground size-3" aria-hidden="true" />
						{:else}
							<FileText class="text-muted-foreground size-3" aria-hidden="true" />
						{/if}
						<span class="max-w-40 truncate">{artifact.label}</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
