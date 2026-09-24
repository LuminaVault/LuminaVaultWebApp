/**
 * The one location fix the server keeps for scheduled jobs —
 * `GET` / `DELETE /v1/me/location`.
 *
 * A live device read (weather, "where am I") overwrites it; a 07:00 job reads
 * it while the phone is asleep. It is never a history, and "Forget location"
 * drops it until the next live read.
 */

import type { RequestOptions } from '#lib/api/client.js';
import type { components } from '#lib/types/generated/api.js';

export type LastKnownLocation = components['schemas']['LastKnownLocationResponse'];

export interface LocationApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export const LOCATION_PRIVACY_LINE =
	'Lumina keeps only the last place your phone shared, so morning tasks like a weather check work while it sleeps. It is overwritten, never a history.';

export function getLastKnownLocation(api: LocationApi): Promise<LastKnownLocation> {
	return api.request<LastKnownLocation>('/v1/me/location');
}

export function forgetLocation(api: LocationApi): Promise<void> {
	return api.request<void>('/v1/me/location', { method: 'DELETE' });
}

/** The place's name, else its coordinates, else `null` when nothing is kept. */
export function locationPlace(location: LastKnownLocation): string | null {
	if (!location.cached) return null;
	const place = location.place?.trim();
	if (place) return place;
	if (typeof location.latitude === 'number' && typeof location.longitude === 'number') {
		return `${location.latitude.toFixed(2)}, ${location.longitude.toFixed(2)}`;
	}
	return 'Unnamed place';
}

/** "Captured 3 hours ago", relative to `now`. `null` without a time. */
export function capturedLabel(
	capturedAt: string | null | undefined,
	now = new Date()
): string | null {
	if (!capturedAt) return null;
	const at = new Date(capturedAt);
	if (Number.isNaN(at.getTime())) return null;
	const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
	if (minutes < 1) return 'Captured just now';
	if (minutes < 60) return `Captured ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `Captured ${hours} hour${hours === 1 ? '' : 's'} ago`;
	const days = Math.floor(hours / 24);
	if (days === 1) return 'Captured yesterday';
	return `Captured ${days} days ago`;
}
