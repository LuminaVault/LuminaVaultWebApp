import { listMirroredJobs, type HermesMirroredJobsResponse } from '#lib/api/hermes-mirror.js';
import {
	failedState,
	loadedState,
	loadingState,
	type CardState
} from '#lib/dashboard/card-state.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { isApiOnline } from '#lib/dashboard/health.js';
import { SHIPPED } from '#lib/shipped-features.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type DashboardStatsResponse = components['schemas']['DashboardStatsResponse'];
export type DashboardProfileResponse = components['schemas']['DashboardProfileResponse'];
export type HomeSummaryResponse = components['schemas']['HomeSummaryResponse'];
export type UsageSummaryResponse = components['schemas']['UsageSummaryResponse'];
export type TaskDTO = components['schemas']['TaskDTO'];
export type InsightDTO = components['schemas']['InsightDTO'];
export type AnalyticsOverviewResponse = components['schemas']['AnalyticsOverviewResponse'];
export type ActivityFeedItemDTO = components['schemas']['ActivityFeedItemDTO'];
export type ActivityFeedResponse = components['schemas']['ActivityFeedResponse'];
export type RetrievalHealthResponse = components['schemas']['RetrievalHealthResponse'];

export class HomeViewModel {
	stats = $state<CardState<DashboardStatsResponse>>(loadingState());
	profile = $state<CardState<DashboardProfileResponse>>(loadingState());
	home = $state<CardState<HomeSummaryResponse>>(loadingState());
	tasks = $state<CardState<TaskDTO[]>>(loadingState());
	insights = $state<CardState<InsightDTO[]>>(loadingState());
	usage = $state<CardState<UsageSummaryResponse>>(loadingState());
	overview = $state<CardState<AnalyticsOverviewResponse>>(loadingState());
	activity = $state<CardState<ActivityFeedItemDTO[]>>(loadingState());
	retrievalHealth = $state<CardState<RetrievalHealthResponse>>(loadingState());
	/** Jobs from the user's Hermes (live, or the last snapshot). Failure is fine: the summary's jobs still show. */
	mirrorJobs = $state<CardState<HermesMirroredJobsResponse>>(loadingState());
	isOnline = $state(true);
	isRefreshing = $state(false);
	period = $state<'today' | 'yesterday' | 'week' | 'month'>('today');

	get displayName(): string {
		const email = session.email;
		if (!email) return 'there';
		const local = email.split('@')[0];
		return local || 'there';
	}

	/**
	 * `silent` skips the reset to skeletons and the refreshing flag, so a
	 * background revalidation replaces each card's data in place instead of
	 * blanking the whole dashboard. Every `load*` below already overwrites its
	 * own card, so the reset only exists to show progress the reader asked for.
	 */
	async refresh({ silent = false }: { silent?: boolean } = {}): Promise<void> {
		if (!silent) {
			this.isRefreshing = true;
			this.stats = loadingState();
			this.profile = loadingState();
			this.home = loadingState();
			this.tasks = loadingState();
			this.insights = loadingState();
			this.usage = loadingState();
			this.overview = loadingState();
			this.activity = loadingState();
			this.retrievalHealth = loadingState();
			this.mirrorJobs = loadingState();
		}

		await Promise.all([
			this.loadStats(),
			this.loadProfile(),
			this.loadHome(),
			this.loadTasks(),
			this.loadInsights(),
			this.loadUsage(),
			this.loadOverview(),
			this.loadActivity(),
			this.loadRetrievalHealth(),
			this.loadMirrorJobs(),
			this.checkHealth()
		]);

		// Only the refresh that raised the flag may lower it — a silent poll
		// finishing mid-way through a manual one must not stop its spinner.
		if (!silent) this.isRefreshing = false;
	}

	private async loadStats(): Promise<void> {
		try {
			const value = await session.api.request<DashboardStatsResponse>('/v1/dashboard/stats');
			this.stats = loadedState(value);
		} catch (error) {
			this.stats = failedState(friendlyLoadError(error));
		}
	}

	private async loadProfile(): Promise<void> {
		try {
			const value = await session.api.request<DashboardProfileResponse>('/v1/dashboard/profile');
			this.profile = loadedState(value);
		} catch (error) {
			this.profile = failedState(friendlyLoadError(error));
		}
	}

	async setPeriod(period: 'today' | 'yesterday' | 'week' | 'month'): Promise<void> {
		if (this.period === period) return;
		this.period = period;
		this.home = loadingState();
		await this.loadHome();
	}

	private async loadHome(): Promise<void> {
		try {
			const value = await session.api.request<HomeSummaryResponse>(
				`/v1/dashboard/home?period=${this.period}`
			);
			this.home = loadedState(value);
		} catch (error) {
			this.home = failedState(friendlyLoadError(error));
		}
	}

	private async loadTasks(): Promise<void> {
		try {
			const value = await session.api.request<{ tasks: TaskDTO[] }>('/v1/tasks?limit=5');
			this.tasks = loadedState(value.tasks ?? []);
		} catch (error) {
			this.tasks = failedState(friendlyLoadError(error));
		}
	}

	private async loadInsights(): Promise<void> {
		try {
			const value = await session.api.request<{ insights: InsightDTO[] }>('/v1/insights?limit=3');
			this.insights = loadedState(value.insights ?? []);
		} catch (error) {
			this.insights = failedState(friendlyLoadError(error));
		}
	}

	private async loadUsage(): Promise<void> {
		try {
			const value = await session.api.request<UsageSummaryResponse>('/v1/analytics/usage-summary');
			this.usage = loadedState(value);
		} catch (error) {
			this.usage = failedState(friendlyLoadError(error));
		}
	}

	private async loadOverview(): Promise<void> {
		try {
			const value = await session.api.request<AnalyticsOverviewResponse>(
				'/v1/analytics/overview?range=30d&scope=active'
			);
			this.overview = loadedState(value);
		} catch (error) {
			this.overview = failedState(friendlyLoadError(error));
		}
	}

	private async loadActivity(): Promise<void> {
		try {
			const value = await session.api.request<ActivityFeedResponse>(
				'/v1/dashboard/activity?limit=8'
			);
			this.activity = loadedState(value.items ?? []);
		} catch (error) {
			this.activity = failedState(friendlyLoadError(error));
		}
	}

	private async loadRetrievalHealth(): Promise<void> {
		try {
			const value = await session.api.request<RetrievalHealthResponse>(
				'/v1/analytics/retrieval-health'
			);
			this.retrievalHealth = loadedState(value);
		} catch (error) {
			this.retrievalHealth = failedState(friendlyLoadError(error));
		}
	}

	private async loadMirrorJobs(): Promise<void> {
		// Only the Crons card reads these, and it is hidden with the flag.
		if (!SHIPPED.hermesAgents) return;
		try {
			this.mirrorJobs = loadedState(await listMirroredJobs(session.api));
		} catch (error) {
			this.mirrorJobs = failedState(friendlyLoadError(error));
		}
	}

	private async checkHealth(): Promise<void> {
		this.isOnline = await isApiOnline();
	}
}

export function createHomeViewModel(): HomeViewModel {
	return new HomeViewModel();
}
