import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import {
	capturedLabel,
	forgetLocation,
	getLastKnownLocation,
	locationPlace,
	type LocationApi
} from './location';

class FakeApi implements LocationApi {
	calls: { path: string; options?: RequestOptions }[] = [];
	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return { cached: false } as T;
	}
}

describe('kept location', () => {
	it('reads and forgets through /v1/me/location', async () => {
		const api = new FakeApi();
		await getLastKnownLocation(api);
		await forgetLocation(api);
		expect(api.calls).toEqual([
			{ path: '/v1/me/location', options: undefined },
			{ path: '/v1/me/location', options: { method: 'DELETE' } }
		]);
	});

	it('names the place, else its coordinates', () => {
		expect(locationPlace({ cached: false, place: 'Lisbon' })).toBeNull();
		expect(locationPlace({ cached: true, place: 'Lisbon, Portugal' })).toBe('Lisbon, Portugal');
		expect(locationPlace({ cached: true, place: ' ', latitude: 38.7223, longitude: -9.1393 })).toBe(
			'38.72, -9.14'
		);
		expect(locationPlace({ cached: true })).toBe('Unnamed place');
	});

	it('says how old the fix is', () => {
		const now = new Date('2026-09-23T12:00:00Z');
		expect(capturedLabel(null, now)).toBeNull();
		expect(capturedLabel('nonsense', now)).toBeNull();
		expect(capturedLabel('2026-09-23T11:59:40Z', now)).toBe('Captured just now');
		expect(capturedLabel('2026-09-23T11:59:00Z', now)).toBe('Captured 1 minute ago');
		expect(capturedLabel('2026-09-23T11:15:00Z', now)).toBe('Captured 45 minutes ago');
		expect(capturedLabel('2026-09-23T09:00:00Z', now)).toBe('Captured 3 hours ago');
		expect(capturedLabel('2026-09-22T09:00:00Z', now)).toBe('Captured yesterday');
		expect(capturedLabel('2026-09-19T09:00:00Z', now)).toBe('Captured 4 days ago');
		// A clock a little ahead of ours is not "in the future".
		expect(capturedLabel('2026-09-23T12:01:00Z', now)).toBe('Captured just now');
	});
});
