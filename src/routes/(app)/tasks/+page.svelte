<script lang="ts">
	import { onMount } from 'svelte';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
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

<div class="mx-auto flex max-w-4xl flex-col gap-6">
	<PageHeader title="Tasks" description="Your todos, projects and reminders.">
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
		<div class="grid gap-6 md:grid-cols-2">
			<SectionPanel title="Projects">
				<div class="flex flex-col gap-2">
					{#each projects as project (project.id)}
						<div class="rounded-lg border border-border/70 bg-card/40 p-3">
							<div class="flex justify-between gap-3">
								<p class="font-medium">{project.name}</p>
								<Badge variant="outline">{project.todoCount ?? 0} todos</Badge>
							</div>
							<p class="text-muted-foreground mt-1 text-sm">
								{project.description ?? 'No description'}
							</p>
						</div>
					{:else}
						<p class="text-muted-foreground rounded-lg border border-border/70 p-4 text-sm">
							No projects.
						</p>
					{/each}
				</div>
			</SectionPanel>

			<SectionPanel title="Reminders">
				<div class="flex flex-col gap-2">
					{#each reminders as reminder (reminder.id)}
						<div class="rounded-lg border border-border/70 bg-card/40 p-3">
							<p class="font-medium">{reminder.title}</p>
							<p class="text-muted-foreground mt-1 text-sm">{reminder.body}</p>
							<p class="text-muted-foreground mt-2 text-xs">
								{reminder.firedAt
									? `Fired ${formatDateTime(reminder.firedAt)}`
									: `Fires ${formatDateTime(reminder.fireAt)}`}
							</p>
						</div>
					{:else}
						<p class="text-muted-foreground rounded-lg border border-border/70 p-4 text-sm">
							No reminders.
						</p>
					{/each}
				</div>
			</SectionPanel>
		</div>
	</StatePanel>
</div>
