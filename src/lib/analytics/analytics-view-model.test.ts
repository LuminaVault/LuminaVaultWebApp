import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsOverview, Recommendation } from './analytics-view-model.svelte';

const request = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request } } }));
vi.mock('#lib/teams/teams.svelte.js', () => ({
	teamsStore: { activeVault: { id: 'personal', isPersonal: true, name: 'Personal' } }
}));

const { AnalyticsViewModel, analyticsRecommendationDestination } =
	await import('./analytics-view-model.svelte');

const overview: AnalyticsOverview = {
	scope: 'active',
	vaultId: '00000000-0000-0000-0000-000000000001',
	range: '30d',
	periodStart: '2026-01-01T00:00:00Z',
	periodEnd: '2026-01-30T00:00:00Z',
	summary: {
		sessions: 2,
		aiRequests: 4,
		tokensIn: 100,
		tokensOut: 50,
		captures: 3,
		retrievals: 7,
		estimatedCostUsdMicros: 1000
	},
	daily: [],
	memoryHealth: {
		score: 75,
		totalMemories: 10,
		staleCount: 2,
		neverRetrievedCount: 1,
		unorganizedCount: 1,
		pendingReviewCount: 0,
		components: []
	},
	recommendations: [
		{
			id: 'memory-review-overdue',
			title: 'Review',
			detail: 'Two memories are due.',
			severity: 'attention',
			actionTitle: 'Review now',
			deepLink: '/memories'
		}
	]
};

describe('AnalyticsViewModel', () => {
	beforeEach(() => request.mockReset());

	it('loads overview and model analytics in parallel', async () => {
		request.mockImplementation(async (path: string) => {
			if (typeof path !== 'string') return { accepted: true };
			if (path.startsWith('/v1/analytics/overview')) return overview;
			if (path.startsWith('/v1/analytics/models')) return { range: '30d', models: [] };
			if (path === '/v1/analytics/events') return { accepted: true };
			throw new Error(`unexpected ${path}`);
		});

		const vm = new AnalyticsViewModel();
		await vm.load();

		expect(vm.overview?.memoryHealth.score).toBe(75);
		expect(vm.loading).toBe(false);
		expect(vm.error).toBeNull();
	});

	it('allows only supported internal recommendation destinations', () => {
		expect(analyticsRecommendationDestination('/memories?filter=unused')).toBe(
			'/memories?filter=unused'
		);
		expect(analyticsRecommendationDestination('/analytics#models')).toBe('/analytics#models');
		expect(analyticsRecommendationDestination('https://attacker.example/memories')).toBe(
			'/analytics'
		);
		expect(analyticsRecommendationDestination('/settings')).toBe('/analytics');
	});

	it('removes a recommendation after snoozing it', async () => {
		request.mockResolvedValue({ accepted: true });
		const vm = new AnalyticsViewModel();
		vm.overview = overview;

		await vm.setRecommendation(overview.recommendations[0] as Recommendation, 'snooze7');

		expect(vm.overview?.recommendations).toHaveLength(0);
		expect(request).toHaveBeenCalledWith(
			'/v1/analytics/recommendations',
			expect.objectContaining({ method: 'PATCH' })
		);
	});

	it('records one content-free model rating per screen', async () => {
		request.mockResolvedValue({ accepted: true });
		vi.stubGlobal('crypto', { randomUUID: () => 'feedback-id' });
		const vm = new AnalyticsViewModel();
		const model = {
			provider: 'openai',
			model: 'gpt-5',
			requests: 2,
			successRate: 1,
			fallbackRate: 0,
			averageLatencyMs: 100,
			p95LatencyMs: 150,
			tokens: 30,
			estimatedCostUsdMicros: 40
		};

		await vm.rateModel(model, 'positive');
		await vm.rateModel(model, 'negative');

		expect(request).toHaveBeenCalledTimes(1);
		expect(request).toHaveBeenCalledWith('/v1/analytics/model-feedback', {
			method: 'POST',
			body: {
				provider: 'openai',
				model: 'gpt-5',
				rating: 'positive',
				idempotencyKey: 'feedback-id'
			}
		});
	});
});
