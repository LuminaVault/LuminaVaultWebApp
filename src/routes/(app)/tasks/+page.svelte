<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import SectionPanel from '$lib/components/parity/SectionPanel.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type {
		Project,
		ProjectListResponse,
		Reminder,
		ReminderListResponse,
		Session,
		SessionListResponse,
		Task,
		TaskListResponse,
		Todo,
		TodoListResponse
	} from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { RefreshCw } from '@lucide/svelte';

	let tasks = $state<Task[]>([]);
	let todos = $state<Todo[]>([]);
	let projects = $state<Project[]>([]);
	let reminders = $state<Reminder[]>([]);
	let sessions = $state<Session[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const [taskResponse, todoResponse, projectResponse, reminderResponse, sessionResponse] =
				await Promise.all([
					session.api.request<TaskListResponse>(parityEndpoints.work.tasks({ limit: 50 })),
					session.api.request<TodoListResponse>(parityEndpoints.work.todos({ limit: 50 })),
					session.api.request<ProjectListResponse>(parityEndpoints.work.projects({ limit: 50 })),
					session.api.request<ReminderListResponse>(parityEndpoints.work.reminders({ limit: 50 })),
					session.api.request<SessionListResponse>(parityEndpoints.work.sessions({ limit: 30 }))
				]);
			tasks = taskResponse.tasks ?? [];
			todos = todoResponse.todos ?? [];
			projects = projectResponse.projects ?? [];
			reminders = reminderResponse.reminders ?? [];
			sessions = sessionResponse.sessions ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load work items.';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex max-w-7xl flex-col gap-6">
	<PageHeader
		title="Tasks"
		description="Desktop workbench for the operational surfaces iOS exposes through Home: tasks, todos, projects, reminders, and sessions."
		endpoints={[
			'GET /v1/tasks',
			'GET /v1/todos',
			'GET /v1/projects',
			'GET /v1/reminders',
			'GET /v1/sessions'
		]}
	>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<StatePanel {loading} {error} empty={false} onRetry={() => void load()}>
		<div class="grid gap-3 sm:grid-cols-5">
			<MetricTile label="Tasks" value={tasks.length} />
			<MetricTile label="Todos" value={todos.length} />
			<MetricTile label="Projects" value={projects.length} />
			<MetricTile label="Reminders" value={reminders.length} />
			<MetricTile label="Sessions" value={sessions.length} />
		</div>

		<div class="grid gap-6 xl:grid-cols-2">
			<SectionPanel
				title="Server tasks"
				description="Long-running server work such as compile, analysis, and skill jobs."
			>
				<div class="flex flex-col gap-2">
					{#each tasks as task (task.id)}
						<div class="rounded-lg border border-border/70 bg-card/40 p-3">
							<div class="flex justify-between gap-3">
								<p class="font-medium">{task.label}</p>
								<Badge variant="outline" class="capitalize">{task.state}</Badge>
							</div>
							<p class="text-muted-foreground mt-1 text-xs">
								{task.kind} · {formatDateTime(task.startedAt)}
							</p>
						</div>
					{:else}
						<p class="text-muted-foreground rounded-lg border border-border/70 p-4 text-sm">
							No active server tasks.
						</p>
					{/each}
				</div>
			</SectionPanel>

			<SectionPanel title="Todos">
				<div class="flex flex-col gap-2">
					{#each todos as todo (todo.id)}
						<div class="rounded-lg border border-border/70 bg-card/40 p-3">
							<div class="flex justify-between gap-3">
								<p class="font-medium {todo.done ? 'line-through text-muted-foreground' : ''}">
									{todo.title}
								</p>
								<Badge variant={todo.done ? 'secondary' : 'outline'}
									>{todo.done ? 'Done' : 'Open'}</Badge
								>
							</div>
							<p class="text-muted-foreground mt-1 text-xs">
								{todo.dueAt ? `Due ${formatDateTime(todo.dueAt)}` : 'No due date'}
							</p>
						</div>
					{:else}
						<p class="text-muted-foreground rounded-lg border border-border/70 p-4 text-sm">
							No todos.
						</p>
					{/each}
				</div>
			</SectionPanel>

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

			<SectionPanel title="Sessions">
				<div class="flex flex-col gap-2">
					{#each sessions as item (item.id)}
						<a
							class="rounded-lg border border-border/70 bg-card/40 p-3 hover:border-primary/40"
							href="/chat/{item.id}"
						>
							<p class="font-medium">{item.title}</p>
							<p class="text-muted-foreground mt-1 line-clamp-2 text-sm">{item.preview}</p>
							<p class="text-muted-foreground mt-2 text-xs">
								{item.messageCount} messages · {formatDateTime(item.lastMessageAt)}
							</p>
						</a>
					{:else}
						<p class="text-muted-foreground rounded-lg border border-border/70 p-4 text-sm">
							No sessions.
						</p>
					{/each}
				</div>
			</SectionPanel>
		</div>
	</StatePanel>
</div>
