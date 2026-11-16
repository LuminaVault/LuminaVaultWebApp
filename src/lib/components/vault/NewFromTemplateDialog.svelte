<script lang="ts">
	/**
	 * Backlog E6.3: "New from template". Lists the user's templates (seeding the
	 * starter set the first time), asks for a title and creates the note. The
	 * note lands unfiled in the inbox, where filing suggests a Space as usual.
	 */
	import { untrack } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import type { VaultFile } from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import {
		createFromTemplate,
		listTemplates,
		templateLabel,
		templateName
	} from '#lib/vault/templates.js';

	interface Props {
		open: boolean;
		onCreated: (file: VaultFile) => void;
	}

	let { open = $bindable(), onCreated }: Props = $props();

	let templates = $state<VaultFile[]>([]);
	let chosen = $state<string | null>(null);
	let title = $state('');
	let loading = $state(false);
	let creating = $state(false);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			templates = await listTemplates(session.api);
			chosen = templates[0]?.path ?? null;
		} catch (err) {
			error = message(err, 'Could not load your templates.');
		} finally {
			loading = false;
		}
	}

	function message(err: unknown, fallback: string): string {
		if (isAPIError(err)) {
			if (err.kind === 'httpError' && err.statusCode === 409) {
				return 'A note with that name already exists. Pick another title.';
			}
			return apiErrorMessage(err);
		}
		return err instanceof Error ? err.message : fallback;
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		if (!chosen || !title.trim()) return;
		creating = true;
		error = null;
		try {
			const file = await createFromTemplate(session.api, {
				template: templateName(chosen),
				title: title.trim()
			});
			open = false;
			title = '';
			onCreated(file);
		} catch (err) {
			error = message(err, 'Could not create the note.');
		} finally {
			creating = false;
		}
	}

	$effect(() => {
		if (open) untrack(() => void load());
	});
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>New from template</Dialog.Title>
			<Dialog.Description>
				Templates are notes in your Templates space. Edit them there to change what new notes start
				with.
			</Dialog.Description>
		</Dialog.Header>

		<form class="flex flex-col gap-4" onsubmit={create}>
			{#if loading}
				<p class="text-muted-foreground text-sm">Loading templates…</p>
			{:else if templates.length === 0}
				<p class="text-muted-foreground text-sm">No templates yet.</p>
			{:else}
				<fieldset class="flex flex-wrap gap-2" data-testid="template-options">
					<legend class="sr-only">Template</legend>
					{#each templates as template (template.path)}
						<button
							type="button"
							aria-pressed={chosen === template.path}
							class="focus-visible:ring-ring/50 h-8 rounded-full border px-3 text-xs font-semibold transition-colors outline-none focus-visible:ring-3 {chosen ===
							template.path
								? 'border-primary bg-primary/15 text-primary'
								: 'border-border text-muted-foreground hover:border-primary/40'}"
							onclick={() => (chosen = template.path)}
						>
							{templateLabel(template.path)}
						</button>
					{/each}
				</fieldset>
			{/if}

			<label class="flex flex-col gap-1 text-sm">
				<span class="font-medium">Title</span>
				<Input bind:value={title} placeholder="Weekly sync" aria-label="Note title" />
			</label>

			{#if error}
				<p class="text-destructive text-sm" role="alert">{error}</p>
			{/if}

			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={creating || loading || !chosen || !title.trim()}>
					{creating ? 'Creating…' : 'Create note'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
