<script lang="ts">
	import { onMount } from 'svelte';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import SectionPanel from '#lib/components/parity/SectionPanel.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import TodoList from '#lib/components/tasks/TodoList.svelte';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { formatDateTime } from '#lib/parity/format.js';
	import type {
		Project,
		ProjectListResponse,
		Reminder,
		ReminderListResponse
	} from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { TodosStore } from '#lib/tasks/todos.svelte.js';
	import { RefreshCw } from '@lucide/svelte';

	const todos = new TodosStore(() => session.api);

	let projects = $state<Project[]>([]);
	let reminders = $state<Reminder[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	/** Apart from the todos, so a failure here never hides the list people came for. */
	async function loadRest() {
		loading = true;
		error = null;
		try {
			const [projectResponse, reminderResponse] = await Promise.all([
				session.api.request<ProjectListResponse>(parityEndpoints.work.projects({ limit: 50 })),
				session.api.request<ReminderListResponse>(parityEndpoints.work.reminders({ limit: 50 }))
			]);
			projects = projectResponse.projects ?? [];
			reminders = reminderResponse.reminders ?? [];
		} catch (err) {
			error = isAPIError(err) ? apiErrorMessage(err) : 'Could not load projects and reminders.';
		} finally {
			loading = false;
		}
	}

	function refresh() {
		void todos.load();
		void loadRest();
	}

	onMount(() => void loadRest());
</script>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-6">
	<PageHeader title="Tasks">
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={refresh}
			disabled={loading || todos.loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<TodoList store={todos} />

	<StatePanel {loading} {error} empty={false} onRetry={() => void loadRest()}>
		<!-- Neither can be added on the web, so an empty one has nothing to offer. -->
		{#if projects.length > 0 || reminders.length > 0}
			<div class="grid gap-6 {projects.length > 0 && reminders.length > 0 ? 'md:grid-cols-2' : ''}">
				{#if projects.length > 0}
					<SectionPanel title="Projects">
						<ul class="flex flex-col gap-2">
							{#each projects as project (project.id)}
								<li class="rounded-lg border border-border/70 bg-card/40 p-3">
									<div class="flex items-baseline justify-between gap-3">
										<p class="font-medium">{project.name}</p>
										<p class="text-muted-foreground shrink-0 text-xs">
											{project.todoCount ?? 0}
											{project.todoCount === 1 ? 'todo' : 'todos'}
										</p>
									</div>
									{#if project.description}
										<p class="text-muted-foreground mt-1 text-sm">{project.description}</p>
									{/if}
								</li>
							{/each}
						</ul>
					</SectionPanel>
				{/if}

				{#if reminders.length > 0}
					<SectionPanel title="Reminders">
						<ul class="flex flex-col gap-2">
							{#each reminders as reminder (reminder.id)}
								<li class="rounded-lg border border-border/70 bg-card/40 p-3">
									<p class="font-medium">{reminder.title}</p>
									{#if reminder.body}
										<p class="text-muted-foreground mt-1 text-sm">{reminder.body}</p>
									{/if}
									<p class="text-muted-foreground mt-2 text-xs">
										{reminder.firedAt
											? `Sent ${formatDateTime(reminder.firedAt)}`
											: `Due ${formatDateTime(reminder.fireAt)}`}
									</p>
								</li>
							{/each}
						</ul>
					</SectionPanel>
				{/if}
			</div>
		{/if}
	</StatePanel>
</div>
