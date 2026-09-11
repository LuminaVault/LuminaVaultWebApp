/**
 * Billing copy. `MeBillingResponse.enforcementEnabled` is the field that makes
 * this honest: the server shipped an entitlement checker with the flag off, so
 * a page that rendered "Free — upgrade to unlock" while every capability was
 * in fact unlocked would be a lie the user could catch.
 */

import { describe, expect, it } from 'vitest';
import { statusLine, tierLabel } from './billing.svelte';
import type { MeBilling } from './billing.svelte';

const base: MeBilling = {
	tier: 'free',
	tierOverride: '',
	inTrial: false,
	daysRemaining: 0,
	enforcementEnabled: true
};

describe('tierLabel', () => {
	it('names every tier the contract allows', () => {
		expect(tierLabel('free')).toBe('Free');
		expect(tierLabel('trial')).toBe('Trial');
		expect(tierLabel('pro')).toBe('Pro');
		expect(tierLabel('ultimate')).toBe('Ultimate');
		expect(tierLabel('lapsed')).toBe('Lapsed');
		expect(tierLabel('archived')).toBe('Archived');
	});
});

describe('statusLine', () => {
	it('counts down a trial', () => {
		expect(statusLine({ ...base, tier: 'trial', inTrial: true, daysRemaining: 9 })).toBe(
			'9 days left in your trial.'
		);
	});

	it('uses the singular on the last day', () => {
		expect(statusLine({ ...base, tier: 'trial', inTrial: true, daysRemaining: 1 })).toBe(
			'1 day left in your trial.'
		);
	});

	it('says so plainly when a trial has run out', () => {
		expect(statusLine({ ...base, tier: 'trial', inTrial: true, daysRemaining: 0 })).toBe(
			'Your trial has ended.'
		);
	});

	it('does not claim a limit while enforcement is off', () => {
		expect(statusLine({ ...base, tier: 'free', enforcementEnabled: false })).toBe(
			'Everything is unlocked during the beta.'
		);
	});

	it('tells a lapsed user what happened', () => {
		expect(statusLine({ ...base, tier: 'lapsed' })).toBe(
			'Your subscription lapsed. Renew on iOS to restore it.'
		);
	});

	it('is quiet on a healthy paid tier', () => {
		expect(statusLine({ ...base, tier: 'pro' })).toBe('Your subscription is active.');
	});
});
