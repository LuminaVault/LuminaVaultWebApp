import { dev } from '$app/env';
import { error } from '@sveltejs/kit';

export const prerender = false;

/** Dev-only gallery. Production requests 404. Not linked from navigation. */
export function load() {
	if (!dev) error(404, 'Not found');
}
