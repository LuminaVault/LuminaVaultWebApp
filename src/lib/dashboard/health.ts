import { PUBLIC_API_BASE_URL } from '$env/static/public';

const HEALTH_TIMEOUT_MS = 2000;

/** GET /health — plaintext ok probe (iOS HealthHTTPClient parity). */
export async function isApiOnline(baseUrl = PUBLIC_API_BASE_URL): Promise<boolean> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

	try {
		const url = new URL('/health', baseUrl.replace(/\/$/, '') + '/');
		const response = await fetch(url, { signal: controller.signal });
		return response.ok;
	} catch {
		return false;
	} finally {
		clearTimeout(timeout);
	}
}
