import type { PathnameWithSearchOrHash } from '$app/types';
import { session } from '#lib/stores/session.svelte.js';
import { teamsStore } from '#lib/teams/teams.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type AnalyticsRange = components['schemas']['AnalyticsRange'];
export type AnalyticsOverview = components['schemas']['AnalyticsOverviewResponse'];
export type ModelEffectiveness = components['schemas']['ModelEffectivenessDTO'];
export type TeamAnalytics = components['schemas']['TeamAnalyticsResponse'];
export type Recommendation = components['schemas']['AnalyticsRecommendationDTO'];
export type RecommendationDisposition = components['schemas']['AnalyticsRecommendationDisposition'];
export type ModelFeedbackRating = components['schemas']['ModelFeedbackRating'];

const recommendationPaths = new Set(['/analytics', '/memories']);

/**
 * Turns a server-supplied recommendation deep link into a destination this app
 * will navigate to. The link is untrusted, so anything that is not one of the
 * two allowlisted pathnames on our own origin collapses to `/analytics`.
 */
export function analyticsRecommendationDestination(deepLink: string): PathnameWithSearchOrHash {
	try {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Parses an untrusted string and is discarded; nothing observes it.
		const parsed = new URL(deepLink, 'https://luminavault.local');

		if (
			parsed.origin !== 'https://luminavault.local' ||
			!recommendationPaths.has(parsed.pathname)
		) {
			return 'analytics';
		}
		// Narrowing is by the allowlist check above, which TypeScript cannot see
		// through a `Set.has`: the pathname is one of `recommendationPaths`, and
		// a search/hash suffix is exactly what `PathnameWithSearchOrHash` allows.
		// `Path`s have no leading slash (SvelteKit 3).
		return `${parsed.pathname.slice(1)}${parsed.search}${parsed.hash}` as PathnameWithSearchOrHash;
	} catch {
		return 'analytics';
	}
}

export class AnalyticsViewModel {
	range = $state<AnalyticsRange>('30d');
	overview = $state<AnalyticsOverview | null>(null);
	models = $state<ModelEffectiveness[]>([]);
	team = $state<TeamAnalytics | null>(null);
	ratedModelKeys = $state<string[]>([]);
	loading = $state(true);
	error = $state<string | null>(null);

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const [overview, modelResponse] = await Promise.all([
				session.api.request<AnalyticsOverview>(
					`/v1/analytics/overview?range=${this.range}&scope=active`
				),
				session.api.request<{ range: AnalyticsRange; models: ModelEffectiveness[] }>(
					`/v1/analytics/models?range=${this.range}&scope=active`
				)
			]);
			this.overview = overview;
			this.models = modelResponse.models;
			if (teamsStore.activeVault && !teamsStore.activeVault.isPersonal) {
				this.team = await session.api.request<TeamAnalytics>(
					`/v1/analytics/team?range=${this.range}`
				);
			} else {
				this.team = null;
			}
			void this.record('analytics_dashboard_viewed');
		} catch (error) {
			this.error = error instanceof Error ? error.message : 'Analytics could not be loaded.';
		} finally {
			this.loading = false;
		}
	}

	async setRange(range: AnalyticsRange): Promise<void> {
		if (range === this.range) return;
		this.range = range;
		void this.record('analytics_range_changed');
		await this.load();
	}

	async setRecommendation(
		item: Recommendation,
		disposition: RecommendationDisposition
	): Promise<void> {
		await session.api.request('/v1/analytics/recommendations', {
			method: 'PATCH',
			body: { recommendationId: item.id, disposition }
		});
		if (this.overview) {
			this.overview = {
				...this.overview,
				recommendations: this.overview.recommendations.filter(
					(candidate) => candidate.id !== item.id
				)
			};
		}
		void this.record(
			disposition === 'dismiss'
				? 'analytics_recommendation_dismissed'
				: 'analytics_recommendation_snoozed',
			item.id
		);
	}

	async openedRecommendation(item: Recommendation): Promise<void> {
		await this.record('analytics_recommendation_opened', item.id);
	}

	async rateModel(model: ModelEffectiveness, rating: ModelFeedbackRating): Promise<void> {
		const key = `${model.provider}:${model.model}`;
		if (this.ratedModelKeys.includes(key)) return;

		await session.api.request('/v1/analytics/model-feedback', {
			method: 'POST',
			body: {
				provider: model.provider,
				model: model.model,
				rating,
				idempotencyKey: crypto.randomUUID()
			}
		});
		this.ratedModelKeys = [...this.ratedModelKeys, key];
	}

	private async record(
		name: components['schemas']['AnalyticsClientEventName'],
		recommendationId?: string
	): Promise<void> {
		try {
			await session.api.request('/v1/analytics/events', {
				method: 'POST',
				body: { name, source: 'web', range: this.range, recommendationId }
			});
		} catch {
			// Product telemetry is best-effort and never blocks the dashboard.
		}
	}
}

export function createAnalyticsViewModel(): AnalyticsViewModel {
	return new AnalyticsViewModel();
}
