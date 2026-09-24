import { formatSettingsError } from '#lib/settings/errors.js';
import { session } from '#lib/stores/session.svelte.js';

export type ImprovementModelMode = 'economy' | 'main';
export type ImprovementAvailability = 'managed' | 'compatible_byo' | 'read_only' | 'unavailable';
export type ImprovementKind = 'curator' | 'soul';
export type ImprovementRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'rolled_back';
export type ImprovementResourceKind = 'skill' | 'job';

export interface ImprovementSettings {
	enabled: boolean;
	curatorEnabled: boolean;
	intervalHours: number;
	minimumIdleHours: number;
	consolidate: boolean;
	pruneBuiltins: boolean;
	backupKeep: number;
	soulReviewEnabled: boolean;
	reviewComplexSessions: boolean;
	soulReviewWindowDays: number;
	soulReviewCooldownHours: number;
	modelMode: ImprovementModelMode;
}

export interface ImprovementStatus {
	settings: ImprovementSettings;
	availability: ImprovementAvailability;
	economyModelAvailable: boolean;
	pendingChanges: number;
	lastCuratorReviewAt?: string;
	lastSoulReviewAt?: string;
	nextReviewAt?: string;
	message?: string;
}

export interface ImprovementRun {
	id: string;
	kind: ImprovementKind;
	status: ImprovementRunStatus;
	trigger: 'manual' | 'weekly' | 'complex_session';
	dryRun: boolean;
	modelUsed?: string;
	reportMarkdown?: string;
	actionsApplied: number;
	actionsSkipped: number;
	createdAt: string;
	failureReason?: string;
}

export interface ImprovementChange {
	id: string;
	kind: ImprovementKind;
	state: 'pending' | 'approved' | 'rejected' | 'applied' | 'stale' | 'failed';
	title: string;
	summary: string;
	patch?: string;
	createdAt: string;
}

export interface ImprovementResource {
	name: string;
	title: string;
	kind: ImprovementResourceKind;
	state: 'active' | 'stale' | 'archived';
	pinned: boolean;
	curatorManaged: boolean;
	lastActivityAt?: string;
}

const defaults: ImprovementSettings = {
	enabled: true,
	curatorEnabled: true,
	intervalHours: 168,
	minimumIdleHours: 2,
	consolidate: true,
	pruneBuiltins: false,
	backupKeep: 5,
	soulReviewEnabled: true,
	reviewComplexSessions: true,
	soulReviewWindowDays: 14,
	soulReviewCooldownHours: 24,
	modelMode: 'economy'
};

export class SelfImprovementViewModel {
	isLoading = $state(true);
	isWorking = $state(false);
	error = $state<string | null>(null);
	status = $state<ImprovementStatus | null>(null);
	settings = $state<ImprovementSettings>({ ...defaults });
	runs = $state<ImprovementRun[]>([]);
	changes = $state<ImprovementChange[]>([]);
	resources = $state<ImprovementResource[]>([]);

	get pendingChanges(): ImprovementChange[] {
		return this.changes.filter((change) => change.state === 'pending');
	}

	get canManage(): boolean {
		return this.status?.availability === 'managed';
	}

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const [status, runs, changes, resources] = await Promise.all([
				session.api.request<ImprovementStatus>('/v1/me/improvement'),
				session.api.request<{ runs: ImprovementRun[] }>('/v1/me/improvement/runs?limit=30'),
				session.api.request<{ changes: ImprovementChange[] }>('/v1/me/improvement/changes'),
				session.api.request<{ skills: ImprovementResource[] }>('/v1/me/improvement/resources')
			]);
			this.status = status;
			this.settings = { ...status.settings };
			this.runs = runs.runs;
			this.changes = changes.changes;
			this.resources = resources.skills;
		} catch (error) {
			this.error = formatSettingsError(error, 'Could not load self-improvement settings.');
		} finally {
			this.isLoading = false;
		}
	}

	async save(): Promise<boolean> {
		return this.work(async () => {
			this.status = await session.api.request<ImprovementStatus>('/v1/me/improvement', {
				method: 'PUT',
				body: { settings: this.settings }
			});
		});
	}

	async runCurator(dryRun: boolean): Promise<boolean> {
		return this.work(async () => {
			const response = await session.api.request<{ run: ImprovementRun }>(
				'/v1/me/improvement/curator/runs',
				{ method: 'POST', body: { dryRun } }
			);
			this.runs = [response.run, ...this.runs.filter((run) => run.id !== response.run.id)];
		});
	}

	async reviewSoul(): Promise<boolean> {
		return this.work(async () => {
			const response = await session.api.request<{ run: ImprovementRun }>(
				'/v1/me/improvement/soul/reviews',
				{ method: 'POST', body: { trigger: 'manual' } }
			);
			this.runs = [response.run, ...this.runs.filter((run) => run.id !== response.run.id)];
		});
	}

	async pin(resource: ImprovementResource, pinned: boolean): Promise<boolean> {
		return this.work(async () => {
			const updated = await session.api.request<ImprovementResource>(
				`/v1/me/improvement/resources/${resource.kind}/${encodeURIComponent(resource.name)}`,
				{ method: 'PATCH', body: { pinned } }
			);
			this.resources = this.resources.map((item) =>
				item.kind === updated.kind && item.name === updated.name ? updated : item
			);
		});
	}

	async decide(change: ImprovementChange, approve: boolean): Promise<boolean> {
		return this.work(async () => {
			const response = await session.api.request<{ change: ImprovementChange }>(
				`/v1/me/improvement/changes/${change.id}/${approve ? 'approve' : 'reject'}`,
				{ method: 'POST' }
			);
			this.changes = this.changes.map((item) =>
				item.id === response.change.id ? response.change : item
			);
		});
	}

	async rollback(run: ImprovementRun): Promise<boolean> {
		return this.work(async () => {
			const response = await session.api.request<{ run: ImprovementRun }>(
				`/v1/me/improvement/runs/${run.id}/rollback`,
				{ method: 'POST' }
			);
			this.runs = this.runs.map((item) => (item.id === response.run.id ? response.run : item));
		});
	}

	private async work(operation: () => Promise<void>): Promise<boolean> {
		this.isWorking = true;
		this.error = null;
		try {
			await operation();
			return true;
		} catch (error) {
			this.error = formatSettingsError(error, 'The self-improvement request failed.');
			return false;
		} finally {
			this.isWorking = false;
		}
	}
}

export function createSelfImprovementViewModel(): SelfImprovementViewModel {
	return new SelfImprovementViewModel();
}
