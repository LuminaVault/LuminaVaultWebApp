import { formatSettingsError } from '#lib/settings/errors.js';
import { session } from '#lib/stores/session.svelte.js';
import type {
	LLMRoutingPolicy,
	RouterBindingsResponse,
	RouterCatalogResponse,
	RouterDashboardResponse,
	RouterProfileDTO,
	RouterProfilesResponse,
	RouterProfileWriteRequest,
	RouterRuleDTO,
	RouterSurface,
	RouterTaskType
} from './types';
import { POLICY_PRESET_OBJECTIVES } from './types';

export class RouterViewModel {
	loading = $state(true);
	saving = $state(false);
	error = $state<string | null>(null);
	profiles = $state<RouterProfileDTO[]>([]);
	defaultProfileID = $state<string | null>(null);
	selectedProfileID = $state<string | null>(null);
	catalog = $state<RouterCatalogResponse | null>(null);
	dashboard = $state<RouterDashboardResponse | null>(null);
	bindings = $state<RouterBindingsResponse['bindings']>([]);
	dirty = $state(false);
	/**
	 * Whether an OpenRouter key or base URL is stored, from /v1/me/providers.
	 * Null when that call failed: unknown, so nothing is hidden or changed.
	 */
	openRouterCredential = $state<boolean | null>(null);

	get selected(): RouterProfileDTO | null {
		return this.profiles.find((profile) => profile.id === this.selectedProfileID) ?? null;
	}

	/**
	 * Auto (Smart) is OpenRouter-only: managed profiles ride the system key;
	 * BYOK profiles need a stored OpenRouter key or base URL, whatever the
	 * primary provider. Mirrors the server's AUTO_REQUIRES_OPENROUTER gate,
	 * which checks the mode Save sends: the profile's own.
	 */
	get isAutoRoutingAvailable(): boolean {
		const profile = this.selected;
		if (!profile) return false;
		return profile.mode === 'managed' || this.openRouterCredential !== false;
	}

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const [profiles, catalog, dashboard, bindings, providers] = await Promise.all([
				session.api.request<RouterProfilesResponse>('/v1/router'),
				session.api.request<RouterCatalogResponse>('/v1/router/catalog'),
				// Only the month's numbers: the profiles below must load without them.
				session.api.request<RouterDashboardResponse>('/v1/router/dashboard').catch(() => null),
				session.api.request<RouterBindingsResponse>('/v1/router/bindings'),
				session.api
					.request<{
						providers: Array<{ provider: string; hasCredential: boolean }>;
					}>('/v1/me/providers')
					.catch(() => null)
			]);
			this.openRouterCredential = providers
				? providers.providers.some(
						(entry) => entry.provider === 'openRouter' && entry.hasCredential
					)
				: null;
			this.profiles = profiles.profiles.map((profile) => this.withSavablePolicy(profile));
			this.defaultProfileID = profiles.defaultProfileID;
			this.selectedProfileID = profiles.defaultProfileID;
			this.catalog = catalog;
			this.dashboard = dashboard;
			this.bindings = bindings.bindings;
			this.dirty = false;
		} catch (error) {
			this.error = formatSettingsError(error, 'Could not load Cerberus Router.');
		} finally {
			this.loading = false;
		}
	}

	/**
	 * The server refuses to save Auto (Smart) on a BYOK profile without a
	 * stored OpenRouter credential. Show such a profile as Balanced, which
	 * Save will then write, instead of a picker with nothing selected and a
	 * save that fails. Not marked dirty. Left alone when the providers call
	 * failed.
	 */
	private withSavablePolicy(profile: RouterProfileDTO): RouterProfileDTO {
		const policy = profile.routingPolicy ?? 'autoSmart';
		if (policy !== 'autoSmart' || profile.mode === 'managed') return profile;
		if (this.openRouterCredential !== false) return profile;
		return {
			...profile,
			routingPolicy: 'balanced',
			objective: POLICY_PRESET_OBJECTIVES.balanced ?? profile.objective
		};
	}

	selectProfile(id: string): void {
		this.selectedProfileID = id;
		this.dirty = false;
	}

	updateWeights(kind: 'quality' | 'cost', value: number): void {
		this.updateSelected((profile) => {
			const next = Math.max(0, Math.min(100, Math.round(value)));
			const quality = kind === 'quality' ? next : Math.min(profile.objective.quality, 100 - next);
			const cost =
				kind === 'cost'
					? Math.min(next, 100 - quality)
					: Math.min(profile.objective.cost, 100 - quality);
			return { ...profile, objective: { quality, cost, latency: 100 - quality - cost } };
		});
	}

	updatePolicy(policy: LLMRoutingPolicy): void {
		this.updateSelected((profile) => {
			const preset = POLICY_PRESET_OBJECTIVES[policy];
			return {
				...profile,
				routingPolicy: policy,
				objective: preset ?? profile.objective
			};
		});
	}

	updateBudget(kind: 'soft' | 'hard', dollars: number): void {
		this.updateSelected((profile) => ({
			...profile,
			budget: {
				...profile.budget,
				[kind === 'soft' ? 'softLimitUsdMicros' : 'hardLimitUsdMicros']:
					dollars > 0 ? Math.round(dollars * 1_000_000) : undefined
			}
		}));
	}

	addRule(): void {
		const profile = this.selected;
		const firstRoute = profile?.defaultAction.routes[0];
		if (!profile || !firstRoute) return;
		const rule: RouterRuleDTO = {
			id: crypto.randomUUID(),
			name: 'New rule',
			enabled: true,
			priority: profile.rules.length + 1,
			taskTypes: ['general'],
			surfaces: ['chat'],
			action: { kind: 'sequential', routes: [{ ...firstRoute }], retryPolicy: 'fast' }
		};
		this.updateSelected((value) => ({ ...value, rules: [...value.rules, rule] }));
	}

	removeRule(id: string): void {
		this.updateSelected((profile) => ({
			...profile,
			rules: profile.rules.filter((rule) => rule.id !== id)
		}));
	}

	updateRule(
		id: string,
		patch: Partial<Pick<RouterRuleDTO, 'name' | 'enabled' | 'taskTypes' | 'surfaces'>>
	): void {
		this.updateSelected((profile) => ({
			...profile,
			rules: profile.rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule))
		}));
	}

	updateRuleRoute(id: string, provider: string, model: string, index = 0): void {
		this.updateSelected((profile) => ({
			...profile,
			rules: profile.rules.map((rule) =>
				rule.id === id
					? {
							...rule,
							action: {
								...rule.action,
								routes: rule.action.routes.map((route, routeIndex) =>
									routeIndex === index ? { provider: provider as never, model } : route
								)
							}
						}
					: rule
			)
		}));
	}

	updateRuleMode(id: string, kind: 'sequential' | 'ensemble'): void {
		this.updateSelected((profile) => ({
			...profile,
			rules: profile.rules.map((rule) => {
				if (rule.id !== id) return rule;
				const routes = [...rule.action.routes];
				if (kind === 'ensemble' && routes.length < 2) {
					const fallback = this.catalog?.models.find(
						(model) =>
							!routes.some(
								(route) => route.provider === model.provider && route.model === model.model
							)
					);
					if (fallback) routes.push({ provider: fallback.provider, model: fallback.model });
				}
				return {
					...rule,
					action: {
						...rule.action,
						kind,
						routes,
						synthesisRoute:
							kind === 'ensemble' ? (rule.action.synthesisRoute ?? routes[0]) : undefined,
						minimumSuccessfulResults: kind === 'ensemble' ? 2 : undefined,
						parallelStrategy:
							kind === 'ensemble' ? (rule.action.parallelStrategy ?? 'consensus') : undefined
					}
				};
			})
		}));
	}

	updateRuleStrategy(
		id: string,
		strategy: 'bestOfN' | 'debate' | 'consensus' | 'specialist'
	): void {
		this.updateSelected((profile) => ({
			...profile,
			rules: profile.rules.map((rule) =>
				rule.id === id ? { ...rule, action: { ...rule.action, parallelStrategy: strategy } } : rule
			)
		}));
	}

	addRuleWorker(id: string): void {
		this.updateSelected((profile) => ({
			...profile,
			rules: profile.rules.map((rule) => {
				if (rule.id !== id || rule.action.routes.length >= 4) return rule;
				const candidate = this.catalog?.models.find(
					(model) =>
						!rule.action.routes.some(
							(route) => route.provider === model.provider && route.model === model.model
						)
				);
				return candidate
					? {
							...rule,
							action: {
								...rule.action,
								routes: [
									...rule.action.routes,
									{ provider: candidate.provider, model: candidate.model }
								]
							}
						}
					: rule;
			})
		}));
	}

	removeRuleWorker(id: string, index: number): void {
		this.updateSelected((profile) => ({
			...profile,
			rules: profile.rules.map((rule) =>
				rule.id === id && rule.action.routes.length > 2
					? {
							...rule,
							action: {
								...rule.action,
								routes: rule.action.routes.filter((_, routeIndex) => routeIndex !== index)
							}
						}
					: rule
			)
		}));
	}

	async save(): Promise<boolean> {
		const profile = this.selected;
		if (!profile || !this.dirty) return false;
		this.saving = true;
		this.error = null;
		try {
			const body: RouterProfileWriteRequest = {
				name: profile.name,
				mode: profile.mode,
				objective: profile.objective,
				budget: profile.budget,
				allowedProviders: profile.allowedProviders,
				blockedProviders: profile.blockedProviders,
				defaultAction: profile.defaultAction,
				rules: profile.rules,
				routingPolicy: profile.routingPolicy ?? 'autoSmart',
				expectedRevision: profile.revision
			};
			const updated = await session.api.request<RouterProfileDTO>(`/v1/router/${profile.id}`, {
				method: 'PUT',
				body
			});
			this.profiles = this.profiles.map((value) => (value.id === updated.id ? updated : value));
			this.dirty = false;
			return true;
		} catch (error) {
			this.error = formatSettingsError(error, 'Could not save the routing profile.');
			return false;
		} finally {
			this.saving = false;
		}
	}

	async makeDefault(): Promise<void> {
		const profile = this.selected;
		if (!profile) return;
		await session.api.request('/v1/router/bindings/user/me', {
			method: 'PUT',
			body: { profileID: profile.id }
		});
		this.defaultProfileID = profile.id;
	}

	availableTasks(): RouterTaskType[] {
		return this.catalog?.taskTypes ?? [];
	}

	availableSurfaces(): RouterSurface[] {
		return this.catalog?.surfaces ?? [];
	}

	private updateSelected(transform: (profile: RouterProfileDTO) => RouterProfileDTO): void {
		const id = this.selectedProfileID;
		if (!id) return;
		this.profiles = this.profiles.map((profile) =>
			profile.id === id ? transform(profile) : profile
		);
		this.dirty = true;
	}
}

export function createRouterViewModel(): RouterViewModel {
	return new RouterViewModel();
}
