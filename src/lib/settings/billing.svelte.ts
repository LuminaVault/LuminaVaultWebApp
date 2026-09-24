import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type MeBilling = components['schemas']['MeBillingResponse'];
export type BillingTier = MeBilling['tier'];

const TIER_LABELS: Record<BillingTier, string> = {
	free: 'Free',
	trial: 'Trial',
	pro: 'Pro',
	ultimate: 'Ultimate',
	lapsed: 'Lapsed',
	archived: 'Archived'
};

export function tierLabel(tier: BillingTier): string {
	return TIER_LABELS[tier];
}

/**
 * One sentence under the tier name.
 *
 * `enforcementEnabled` comes first on purpose: the server ships the
 * entitlement checker with the flag off, and telling someone they are limited
 * while nothing is actually gated is a claim they can disprove in one click.
 */
export function statusLine(billing: MeBilling): string {
	if (!billing.enforcementEnabled) return 'Everything is unlocked during the beta.';

	if (billing.inTrial) {
		if (billing.daysRemaining <= 0) return 'Your trial has ended.';
		const unit = billing.daysRemaining === 1 ? 'day' : 'days';
		return `${billing.daysRemaining} ${unit} left in your trial.`;
	}

	switch (billing.tier) {
		case 'lapsed':
			return 'Your subscription lapsed. Renew on iOS to restore it.';
		case 'archived':
			return 'This account is archived.';
		case 'free':
			return 'You are on the free tier.';
		default:
			return 'Your subscription is active.';
	}
}

export function createBillingViewModel() {
	let isLoading = $state(true);
	let error = $state<string | null>(null);
	let billing = $state<MeBilling | null>(null);

	return {
		get isLoading() {
			return isLoading;
		},
		get error() {
			return error;
		},
		get billing() {
			return billing;
		},
		get tierLabel() {
			return billing ? tierLabel(billing.tier) : '';
		},
		get statusLine() {
			return billing ? statusLine(billing) : '';
		},
		async load() {
			isLoading = true;
			error = null;
			try {
				billing = await session.api.request<MeBilling>('/v1/auth/me/billing');
			} catch (cause) {
				error = session.formatError(cause);
			} finally {
				isLoading = false;
			}
		}
	};
}
