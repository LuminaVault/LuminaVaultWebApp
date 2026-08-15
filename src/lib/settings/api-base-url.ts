import { PUBLIC_API_BASE_URL } from '$env/static/public';

const STORAGE_KEY = 'lv.apiBaseUrl';

/**
 * The bearer token is attached to whatever base URL this returns, so a malicious
 * override (set via XSS or a rogue actor writing localStorage) is a token-exfil
 * channel. Reject anything that isn't a well-formed absolute http(s) URL, and
 * refuse plaintext `http://` except for loopback/private hosts (BYO/dev). This
 * does not fully close XSS-driven `https://evil` exfil — the durable fix is an
 * httpOnly refresh cookie (tracked as a server-contract follow-up).
 */
function isLoopbackOrPrivateHost(host: string): boolean {
	if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
	// RFC1918 / link-local
	return /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

export function isValidApiBaseUrl(url: string): boolean {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
	if (parsed.protocol === 'http:' && !isLoopbackOrPrivateHost(parsed.hostname)) return false;
	return true;
}

export function getEffectiveApiBaseUrl(): string {
	const fallback = PUBLIC_API_BASE_URL.replace(/\/$/, '');
	if (typeof localStorage === 'undefined') return fallback;
	const override = localStorage.getItem(STORAGE_KEY)?.trim();
	if (override && isValidApiBaseUrl(override)) return override.replace(/\/$/, '');
	return fallback;
}

export function getApiBaseUrlOverride(): string | null {
	if (typeof localStorage === 'undefined') return null;
	const override = localStorage.getItem(STORAGE_KEY);
	if (override && !isValidApiBaseUrl(override)) return null;
	return override;
}

export function setApiBaseUrlOverride(url: string | null): void {
	if (typeof localStorage === 'undefined') return;
	if (!url?.trim()) {
		localStorage.removeItem(STORAGE_KEY);
		return;
	}
	const trimmed = url.trim().replace(/\/$/, '');
	if (!isValidApiBaseUrl(trimmed)) {
		throw new Error(
			'Invalid API base URL: must be an absolute https:// URL (http:// allowed only for localhost/private hosts).'
		);
	}
	localStorage.setItem(STORAGE_KEY, trimmed);
}

export async function probeHealth(baseUrl: string, timeoutMs = 2000): Promise<boolean> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetch(new URL('/health', `${baseUrl.replace(/\/$/, '')}/`), {
			signal: controller.signal
		});
		return response.ok;
	} catch {
		return false;
	} finally {
		clearTimeout(timeout);
	}
}
