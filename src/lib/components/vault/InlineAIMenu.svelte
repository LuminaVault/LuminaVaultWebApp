<script lang="ts">
	/**
	 * Calm inline AI action bar for the note editor.
	 * Streams/requests grounded Markdown output using the existing chat
	 * completions endpoint and ALWAYS previews output with Accept / Reject
	 * before modifying the user's note.
	 */
	import { Button } from '#lib/components/ui/button/index.js';
	import type { ApiClient } from '#lib/api/client.js';
	import type { SlashWorkflowID } from '#lib/vault/slash-commands.js';

	export type NoteAIActionID = 'summarize' | 'clean-up' | SlashWorkflowID;

	const ACTIONS: { id: NoteAIActionID; label: string; instruction: string }[] = [
		{
			id: 'summarize',
			label: 'Summarize',
			instruction: 'Write a concise 3-bullet summary of this note in clean Markdown.'
		},
		{
			id: 'clean-up',
			label: 'Clean up',
			instruction:
				'Lightly edit this note for clarity and clean Markdown formatting without dropping any facts or links.'
		},
		{
			id: 'recap-meeting',
			label: 'Recap meeting',
			instruction:
				'Extract a crisp meeting recap in Markdown with sections: Decisions, Owners, and Action items (- [ ] checkboxes).'
		},
		{
			id: 'draft-reply',
			label: 'Draft reply',
			instruction: 'Draft a clear, concise reply grounded strictly in this note.'
		},
		{
			id: 'extract-reminders',
			label: 'Extract reminders',
			instruction:
				'Extract actionable reminders and tasks as a clean Markdown checklist (- [ ] task — due date if mentioned).'
		},
		{
			id: 'quiz-me',
			label: 'Quiz me',
			instruction:
				'Write 3 short active-recall questions grounded strictly in this note (with brief answers hidden under a bold label).'
		}
	];

	let {
		api,
		noteTitle,
		noteBody,
		onAccept,
		onClose
	}: {
		api: Pick<ApiClient, 'request'>;
		noteTitle: string;
		noteBody: string;
		onAccept: (output: string, mode: 'append' | 'replace') => void;
		onClose: () => void;
	} = $props();

	let running = $state(false);
	let activeAction = $state<NoteAIActionID | null>(null);
	let preview = $state<string | null>(null);
	let error = $state<string | null>(null);

	export async function run(actionId: NoteAIActionID) {
		const spec = ACTIONS.find((a) => a.id === actionId);
		if (!spec) return;
		activeAction = actionId;
		running = true;
		preview = null;
		error = null;
		try {
			const res = await api.request<{
				choices?: { message?: { content?: string } }[];
				content?: string;
				message?: { content?: string };
			}>('/v1/chat/completions', {
				method: 'POST',
				bodyEncoding: 'json',
				body: {
					messages: [
						{
							role: 'system',
							content:
								'You are a grounded Markdown writing assistant inside LuminaVault. Use only the provided note context. Output clean Markdown only, no preamble.'
						},
						{
							role: 'user',
							content: `Task: ${spec.instruction}\n\nNote title: ${noteTitle}\n\n${noteBody}`
						}
					]
				}
			});
			const text =
				res.choices?.[0]?.message?.content ?? res.message?.content ?? res.content ?? '';
			if (!text.trim()) {
				error = 'No output returned. Try again with a bit more text in the note.';
			} else {
				preview = text.trim();
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not run that action right now.';
		} finally {
			running = false;
		}
	}
</script>

<div
	class="border-border bg-card mb-3 flex flex-col gap-2 rounded-[10px] border p-2.5"
	role="region"
	aria-label="Note actions"
>
	<div class="flex flex-wrap items-center gap-1.5">
		{#each ACTIONS as action (action.id)}
			<button
				type="button"
				disabled={running}
				onclick={() => void run(action.id)}
				class="border-border hover:bg-muted/70 rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 {activeAction ===
				action.id
					? 'bg-muted text-foreground'
					: 'text-muted-foreground'}"
			>
				{action.label}
			</button>
		{/each}
		<Button variant="ghost" size="sm" class="ml-auto h-7 px-2 text-xs" onclick={onClose}>
			Close
		</Button>
	</div>

	{#if running}
		<p class="text-muted-foreground text-xs">Drafting from this note…</p>
	{/if}

	{#if error}
		<p class="text-destructive text-xs" role="alert">{error}</p>
	{/if}

	{#if preview}
		<div class="border-border bg-background rounded-[6px] border p-3">
			<p class="text-muted-foreground mb-1.5 text-[11px] font-medium">
				Preview — review before inserting
			</p>
			<pre class="whitespace-pre-wrap font-sans text-[13px] leading-relaxed">{preview}</pre>
			<div class="mt-2.5 flex items-center gap-2">
				<Button
					size="sm"
					class="h-7 px-2.5 text-xs"
					onclick={() => {
						if (preview) onAccept(preview, 'append');
						preview = null;
					}}
				>
					Insert below
				</Button>
				<Button
					variant="outline"
					size="sm"
					class="h-7 px-2.5 text-xs"
					onclick={() => {
						if (preview) onAccept(preview, 'replace');
						preview = null;
					}}
				>
					Replace note
				</Button>
				<Button
					variant="ghost"
					size="sm"
					class="h-7 px-2.5 text-xs"
					onclick={() => (preview = null)}
				>
					Discard
				</Button>
			</div>
		</div>
	{/if}
</div>
