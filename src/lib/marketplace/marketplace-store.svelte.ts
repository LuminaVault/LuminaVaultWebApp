import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import { queryString } from '#lib/parity/endpoints.js';
import { SHIPPED } from '#lib/shipped-features.js';
import { session } from '#lib/stores/session.svelte.js';
import type {
	MarketplacePlugin,
	MarketplaceReview,
	PluginCategory,
	PluginInstall,
	PluginPermission
} from './types';

/**
 * Leaves out a plugin that would do nothing, unless it is installed: then it
 * stays, so it can be removed.
 */
export function listedPlugins<T extends { slug: string }>(
	plugins: T[],
	installs: Pick<PluginInstall, 'pluginSlug'>[]
): T[] {
	return plugins.filter(
		({ slug }) =>
			slug !== 'byok-embeddings' ||
			SHIPPED.ownEmbeddingsKey ||
			installs.some((install) => install.pluginSlug === slug)
	);
}

class MarketplaceStore {
	plugins = $state<MarketplacePlugin[]>([]);
	installs = $state<PluginInstall[]>([]);
	loading = $state(false);
	error = $state<string | null>(null);
	query = $state('');
	category = $state<PluginCategory | 'all'>('all');

	get installsBySlug(): Map<string, PluginInstall> {
		return new Map(this.installs.map((install) => [install.pluginSlug, install]));
	}

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local query builder, stringified into `suffix` below and then dropped.
			const params = new URLSearchParams();
			if (this.query.trim()) params.set('query', this.query.trim());
			if (this.category !== 'all') params.set('category', this.category);
			// `queryString`: a two-word search must not arrive as `note+taking`.
			const suffix = params.size ? `?${queryString(params)}` : '';
			const [catalog, installs] = await Promise.all([
				session.api.request<{ items: MarketplacePlugin[] }>(`/v1/marketplace/plugins${suffix}`),
				session.api.request<{ items: PluginInstall[] }>('/v1/plugins/installs')
			]);
			this.plugins = listedPlugins(catalog.items, installs.items);
			this.installs = installs.items;
		} catch (error) {
			this.error = isAPIError(error) ? apiErrorMessage(error) : 'Marketplace could not be loaded.';
		} finally {
			this.loading = false;
		}
	}

	async detail(slug: string): Promise<MarketplacePlugin> {
		return session.api.request<MarketplacePlugin>(
			`/v1/marketplace/plugins/${encodeURIComponent(slug)}`
		);
	}

	async refreshInstalls(): Promise<void> {
		const response = await session.api.request<{ items: PluginInstall[] }>('/v1/plugins/installs');
		this.installs = response.items;
	}

	async reviews(slug: string): Promise<MarketplaceReview[]> {
		const response = await session.api.request<{ items: MarketplaceReview[] }>(
			`/v1/marketplace/plugins/${encodeURIComponent(slug)}/reviews`
		);
		return response.items;
	}

	async install(
		plugin: MarketplacePlugin,
		permissions: PluginPermission[],
		config: Record<string, string>
	): Promise<void> {
		const current = this.installsBySlug.get(plugin.slug);
		const upgrading =
			current?.marketplaceVersionId !== undefined &&
			current.marketplaceVersionId !== plugin.latestVersion.id;
		const install = await session.api.request<PluginInstall>(
			`/v1/marketplace/plugins/${encodeURIComponent(plugin.slug)}/${upgrading ? 'upgrade' : 'install'}`,
			{
				method: 'POST',
				body: upgrading
					? {
							fromVersionId: current.marketplaceVersionId,
							toVersionId: plugin.latestVersion.id,
							grantedPermissions: permissions,
							config
						}
					: {
							versionId: plugin.latestVersion.id,
							grantedPermissions: permissions,
							config
						}
			}
		);
		this.installs = [
			...this.installs.filter((item) => item.pluginSlug !== install.pluginSlug),
			install
		];
	}

	async rate(slug: string, rating: number, body: string): Promise<MarketplaceReview> {
		return session.api.request<MarketplaceReview>(
			`/v1/marketplace/plugins/${encodeURIComponent(slug)}/rating`,
			{ method: 'PUT', body: { rating, body: body.trim() || null } }
		);
	}

	async uninstall(install: PluginInstall): Promise<void> {
		await session.api.request(`/v1/plugins/installs/${install.id}`, { method: 'DELETE' });
		this.installs = this.installs.filter((item) => item.id !== install.id);
	}
}

export const marketplaceStore = new MarketplaceStore();
