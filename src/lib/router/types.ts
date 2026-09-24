import type { components } from '#lib/types/generated/api.js';

export type RouterProfileDTO = components['schemas']['RouterProfileDTO'];
export type RouterProfileWriteRequest = components['schemas']['RouterProfileWriteRequest'];
export type RouterRuleDTO = components['schemas']['RouterRuleDTO'];
export type RouterActionDTO = components['schemas']['RouterActionDTO'];
export type RouterCatalogResponse = components['schemas']['RouterCatalogResponse'];
export type RouterDashboardResponse = components['schemas']['RouterDashboardResponse'];
export type RouterProfilesResponse = components['schemas']['RouterProfilesResponse'];
export type RouterBindingsResponse = components['schemas']['RouterBindingsResponse'];
export type RouterTaskType = components['schemas']['RouterTaskType'];
export type RouterSurface = components['schemas']['RouterSurface'];
export type ProviderID = components['schemas']['ProviderID'];
export type LLMRoutingPolicy = components['schemas']['LLMRoutingPolicy'];

/** UI metadata for the routing-policy picker. Order = display order. */
export const ROUTING_POLICIES: ReadonlyArray<{
	id: LLMRoutingPolicy;
	label: string;
	description: string;
	recommended?: boolean;
}> = [
	{
		id: 'autoSmart',
		label: 'Auto (Smart)',
		description:
			'Picks the smallest sufficient model per request — complexity and task type decide.',
		recommended: true
	},
	{
		id: 'balanced',
		label: 'Balanced',
		description: 'Even trade-off between quality, cost, and latency.'
	},
	{
		id: 'fastCheap',
		label: 'Fast & Cheap',
		description: 'Favors low cost and quick answers over top-tier quality.'
	},
	{
		id: 'maxQuality',
		label: 'Max Quality',
		description: 'Always leans on the strongest models, whatever the cost.'
	},
	{
		id: 'locked',
		label: 'Locked to primary',
		description: 'No routing — every request goes to your configured primary model.'
	}
];

/** Preset objective weights per policy — mirrors LLMRoutingPolicy.presetObjective in Swift. */
export const POLICY_PRESET_OBJECTIVES: Partial<
	Record<LLMRoutingPolicy, { quality: number; cost: number; latency: number }>
> = {
	fastCheap: { quality: 20, cost: 50, latency: 30 },
	balanced: { quality: 50, cost: 25, latency: 25 },
	maxQuality: { quality: 80, cost: 10, latency: 10 }
};
