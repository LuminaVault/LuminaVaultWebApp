<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import WorkflowCanvas from '#lib/components/workflows/WorkflowCanvas.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { labels, WorkflowEditor } from '#lib/workflows/workflow-editor.svelte.js';
	import type { WorkflowLimitsDTO, WorkflowNodeKind } from '#lib/workflows/types.js';
	import { ArrowLeft, Copy, KeyRound, Play, Save, Send, Trash2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	const workflowID = $derived(page.params.id ?? '');
	let editor = $state(new WorkflowEditor(''));
	const nodeKinds: WorkflowNodeKind[] = [
		'llm',
		'skill',
		'memorySearch',
		'memoryWrite',
		'template',
		'condition',
		'approval',
		'output'
	];
	let webhookCredential = $state<{ path: string; secret: string } | null>(null);
	let canAuthor = $state(false);

	$effect(() => {
		const id = workflowID;
		if (!id) return;
		const instance = new WorkflowEditor(id);
		editor = instance;
		webhookCredential = null;
		void instance.load();
		void instance.loadVersions();
	});

	onMount(() => {
		void loadAccess();
	});

	async function loadAccess() {
		try {
			canAuthor = (await session.api.request<WorkflowLimitsDTO>('/v1/workflows/limits')).canAuthor;
		} catch {
			canAuthor = false;
		}
	}

	function connectInOrder() {
		if (!editor.detail) return;
		const nodes = editor.detail.definition.nodes;
		editor.detail.definition.edges = nodes.slice(1).map((node, index) => ({
			id: crypto.randomUUID(),
			sourceNodeID: nodes[index].id,
			sourcePort: 'output',
			targetNodeID: node.id,
			targetPort: 'input'
		}));
		toast.success('Nodes connected in outline order.');
	}
	async function save() {
		try {
			await editor.save();
			toast.success('Draft saved.');
		} catch {
			toast.error('Could not save this draft.');
		}
	}
	async function publish() {
		try {
			if (!(await editor.validate())) {
				toast.error(
					editor.validationIssues[0]?.message ?? 'Fix validation errors before publishing.'
				);

				return;
			}
			await editor.publish();
			await editor.loadVersions();
			toast.success('Workflow published.');
		} catch {
			toast.error('Fix validation errors before publishing.');
		}
	}
	async function run() {
		try {
			const queued = await editor.run();
			await goto(resolve(`studio/runs/${queued.id}`));
		} catch {
			toast.error('Publish the workflow before running it.');
		}
	}
	async function rotateWebhook() {
		try {
			webhookCredential = await editor.rotateWebhook();
			toast.success('Webhook secret rotated. Copy it now; it will not be shown again.');
		} catch {
			toast.error('Publish a webhook-triggered workflow first.');
		}
	}
	async function copy(value: string) {
		await navigator.clipboard.writeText(value);
		toast.success('Copied.');
	}

	setPageTitle(() => editor.detail?.workflow.name);
</script>

{#if editor.loading}<p class="text-muted-foreground">Loading workflow…</p>
{:else if editor.error}<p class="text-destructive" role="alert">{editor.error}</p>
{:else if editor.detail}
	<div class="flex min-h-[calc(100dvh-7rem)] flex-col gap-4">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex min-w-0 items-center gap-3">
				<a
					href={resolve('studio')}
					aria-label="Back to Studio"
					class="hover:bg-muted rounded-lg p-2"><ArrowLeft class="size-4" /></a
				>
				<div class="min-w-0">
					<Input
						aria-label="Workflow name"
						class="h-9 max-w-md border-0 bg-transparent px-0 text-lg font-semibold"
						disabled={!canAuthor}
						value={editor.detail.workflow.name}
						oninput={(event) =>
							editor.detail && (editor.detail.workflow.name = event.currentTarget.value)}
					/>
					<p class="text-muted-foreground text-xs">
						Draft revision {editor.detail.workflow.draftRevision}{editor.detail.workflow
							.publishedVersion
							? ` · Published v${editor.detail.workflow.publishedVersion}`
							: ''}
					</p>
				</div>
			</div>
			<div class="flex gap-2">
				<Button variant="outline" class="gap-1" disabled={!canAuthor} onclick={() => void run()}
					><Play class="size-4" />Run</Button
				>

				<Button
					variant="outline"
					class="gap-1"
					onclick={() => void save()}
					disabled={!canAuthor || editor.saving}><Save class="size-4" />Save</Button
				><Button class="gap-1" disabled={!canAuthor} onclick={() => void publish()}
					><Send class="size-4" />Publish</Button
				>
			</div>
		</header>
		{#if !canAuthor}
			<p
				class="rounded-xl border border-border bg-muted/35 px-4 py-3 text-sm text-muted-foreground"
			>
				This workflow is read-only on your current plan.
			</p>
		{/if}
		{#if editor.detail.definition.trigger === 'webhook'}
			<section
				class="border-border bg-card/50 flex flex-wrap items-center gap-3 rounded-xl border p-3"
			>
				<Button
					variant="outline"
					class="gap-1"
					disabled={!canAuthor}
					onclick={() => void rotateWebhook()}
				>
					<KeyRound class="size-4" />Rotate webhook secret
				</Button>
				{#if webhookCredential}
					<code class="bg-muted max-w-full overflow-x-auto rounded px-2 py-1 text-xs"
						>{webhookCredential.path}</code
					>
					<code class="bg-muted max-w-full overflow-x-auto rounded px-2 py-1 text-xs"
						>{webhookCredential.secret}</code
					>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Copy webhook secret"
						onclick={() => void copy(webhookCredential?.secret ?? '')}
						><Copy class="size-4" /></Button
					>
				{/if}
			</section>
		{/if}
		{#if editor.validationIssues.length}
			<section class="rounded-xl border border-destructive/35 bg-destructive/5 p-3" role="alert">
				<p class="text-sm font-medium">This draft needs attention</p>
				<ul class="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
					{#each editor.validationIssues as issue (issue.id)}<li>{issue.message}</li>{/each}
				</ul>
			</section>
		{/if}

		<div class="grid flex-1 gap-3 lg:grid-cols-[15rem_minmax(0,1fr)_19rem]">
			<aside class="border-border bg-card/50 rounded-2xl border p-3">
				<label
					class="block px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
				>
					Trigger
					<select
						class="mt-2 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm normal-case tracking-normal text-foreground"
						disabled={!canAuthor}
						value={editor.detail.definition.trigger}
						onchange={(event) => {
							if (!editor.detail) return;
							editor.detail.definition.trigger = event.currentTarget
								.value as typeof editor.detail.definition.trigger;
							editor.detail.definition.triggerConfiguration = {};
						}}
					>
						<option value="manual">Manual</option>
						<option value="chat">From chat</option>
						<option value="schedule">Schedule</option>
						<option value="webhook">Webhook</option>
					</select>
				</label>
				<h2 class="px-2 text-sm font-semibold">Node library</h2>
				<div class="mt-3 grid gap-1">
					{#each nodeKinds as kind (kind)}<Button
							variant="ghost"
							class="justify-start"
							disabled={!canAuthor}
							onclick={() => editor.addNode(kind)}>{labels[kind]}</Button
						>{/each}
				</div>
				<Button
					variant="outline"
					size="sm"
					class="mt-4 w-full"
					disabled={!canAuthor}
					onclick={connectInOrder}>Connect in outline order</Button
				>
				<h3 class="mt-6 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
					Accessible outline
				</h3>
				<ol class="mt-2 space-y-1">
					{#each editor.detail.definition.nodes as node, index (node.id)}<li>
							<button
								type="button"
								class="hover:bg-muted w-full rounded-lg px-2 py-2 text-left text-sm {editor.selectedNodeID ===
								node.id
									? 'bg-primary/10 text-primary'
									: ''}"
								onclick={() => (editor.selectedNodeID = node.id)}>{index + 1}. {node.name}</button
							>
						</li>
					{/each}
				</ol>
				{#if editor.versions.length}
					<h3 class="mt-6 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
						Published history
					</h3>
					<div class="mt-2 space-y-1">
						{#each editor.versions as version (version.id)}
							<button
								type="button"
								class="w-full rounded-lg px-2 py-2 text-left text-xs hover:bg-muted"
								disabled={!canAuthor}
								onclick={() => void editor.restore(version.version)}
							>
								Version {version.version} · {new Date(version.createdAt).toLocaleDateString()}
							</button>
						{/each}
					</div>
				{/if}
			</aside>

			<div
				class:pointer-events-none={!canAuthor}
				class="border-border bg-card/35 min-w-0 rounded-2xl border p-2"
			>
				<WorkflowCanvas {editor} />
			</div>

			<aside
				class:pointer-events-none={!canAuthor}
				class:opacity-70={!canAuthor}
				class="border-border bg-card/50 rounded-2xl border p-4"
			>
				{#if editor.selectedNode}<div class="flex items-center justify-between">
						<h2 class="font-semibold">Configure node</h2>
						{#if editor.selectedNode.kind !== 'trigger'}<Button
								variant="ghost"
								size="icon"
								aria-label="Delete selected node"
								onclick={() => editor.removeSelected()}><Trash2 class="size-4" /></Button
							>{/if}
					</div>
					<label class="mt-4 block text-sm"
						>Name<Input
							class="mt-2"
							value={editor.selectedNode.name}
							oninput={(event) => {
								if (editor.selectedNode) editor.selectedNode.name = event.currentTarget.value;
							}}
						/></label
					>
					<p class="text-muted-foreground mt-2 text-xs capitalize">{editor.selectedNode.kind}</p>
					{#if editor.selectedNode.kind === 'trigger'}
						{#if editor.detail.definition.trigger === 'schedule'}
							<label class="mt-4 block text-sm"
								>Cron expression<Input
									class="mt-2"
									placeholder="0 * * * *"
									value={editor.detail.definition.triggerConfiguration.cron ?? ''}
									oninput={(event) => {
										if (editor.detail)
											editor.detail.definition.triggerConfiguration.cron =
												event.currentTarget.value;
									}}
								/></label
							>
							<label class="mt-3 block text-sm"
								>Timezone<Input
									class="mt-2"
									placeholder="UTC"
									value={editor.detail.definition.triggerConfiguration.timezone ?? 'UTC'}
									oninput={(event) => {
										if (editor.detail)
											editor.detail.definition.triggerConfiguration.timezone =
												event.currentTarget.value;
									}}
								/></label
							>
							<p class="mt-3 text-xs text-muted-foreground">
								Your plan requires at least {editor.detail.workflow.publishedVersion
									? 'the configured'
									: 'the allowed'} schedule interval.
							</p>
						{:else}<p class="mt-4 text-sm text-muted-foreground">
								This node receives the {editor.detail.definition.trigger} trigger payload.
							</p>{/if}
					{:else if editor.selectedNode.kind === 'llm'}<label class="mt-4 block text-sm"
							>Prompt<textarea
								class="border-input bg-background mt-2 min-h-32 w-full rounded-lg border p-3 text-sm"
								value={editor.selectedNode.configuration.prompt ?? ''}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.prompt = event.currentTarget.value;
								}}></textarea></label
						><label class="mt-3 block text-sm"
							>Router profile ID<Input
								class="mt-2"
								value={editor.selectedNode.configuration.profileID ?? ''}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.profileID = event.currentTarget.value;
								}}
							/></label
						>{:else if editor.selectedNode.kind === 'approval'}<label class="mt-4 block text-sm"
							>Approval message<textarea
								class="border-input bg-background mt-2 min-h-24 w-full rounded-lg border p-3 text-sm"
								value={editor.selectedNode.configuration.message ?? ''}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.message = event.currentTarget.value;
								}}></textarea></label
						>{:else if editor.selectedNode.kind === 'forEach'}<label class="mt-4 block text-sm"
							>Items (JSON array, CSV, or lines)<textarea
								class="border-input bg-background mt-2 min-h-24 w-full rounded-lg border p-3 text-sm"
								value={editor.selectedNode.configuration.items ?? ''}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.items = event.currentTarget.value;
								}}></textarea></label
						><label class="mt-3 block text-sm"
							>Template<Input
								class="mt-2"
								value={editor.selectedNode.configuration.template ?? '{{item}}'}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.template = event.currentTarget.value;
								}}
							/></label
						><label class="mt-3 block text-sm"
							>Maximum iterations (1–20)<Input
								class="mt-2"
								type="number"
								min="1"
								max="20"
								value={editor.selectedNode.configuration.maxIterations ?? '20'}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.maxIterations = event.currentTarget.value;
								}}
							/></label
						>{:else if editor.selectedNode.kind === 'whileLoop'}<label class="mt-4 block text-sm"
							>Condition<Input
								class="mt-2"
								value={editor.selectedNode.configuration.condition ?? 'false'}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.condition = event.currentTarget.value;
								}}
							/></label
						><label class="mt-3 block text-sm"
							>Continue while equal to<Input
								class="mt-2"
								value={editor.selectedNode.configuration.equals ?? 'true'}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.equals = event.currentTarget.value;
								}}
							/></label
						><label class="mt-3 block text-sm"
							>Iteration template<Input
								class="mt-2"
								value={editor.selectedNode.configuration.template ?? '{{previous}}'}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.template = event.currentTarget.value;
								}}
							/></label
						><label class="mt-3 block text-sm"
							>Maximum iterations (1–20)<Input
								class="mt-2"
								type="number"
								min="1"
								max="20"
								value={editor.selectedNode.configuration.maxIterations ?? '20'}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.maxIterations = event.currentTarget.value;
								}}
							/></label
						>{:else}<label class="mt-4 block text-sm"
							>Value or mapping<Input
								class="mt-2"
								value={editor.selectedNode.configuration.value ?? ''}
								oninput={(event) => {
									if (editor.selectedNode)
										editor.selectedNode.configuration.value = event.currentTarget.value;
								}}
							/></label
						>{/if}
					<p class="text-muted-foreground mt-4 text-xs">
						Use expressions such as {'{{trigger.topic}}'} or {'{{nodes.node-id.text}}'}.
					</p>{:else}<p class="text-muted-foreground text-sm">
						Select a node to edit its settings.
					</p>{/if}
			</aside>
		</div>
	</div>
{/if}
