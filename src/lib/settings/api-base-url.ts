import { PUBLIC_API_BASE_URL } from '$env/static/public';

const STORAGE_KEY = 'lv.apiBaseUrl';

export function getEffectiveApiBaseUrl(): string {
	const fallback = PUBLIC_API_BASE_URL.replace(/\/$/, '');
	if (typeof localStorage === 'undefined') return fallback;
	const override = localStorage.getItem(STORAGE_KEY)?.trim();
	if (override) return override.replace(/\/$/, '');
	return fallback;
}

export function getApiBaseUrlOverride(): string | null {
	if (typeof localStorage === 'undefined') return null;
	return localStorage.getItem(STORAGE_KEY);
}

export function setApiBaseUrlOverride(url: string | null): void {
	if (typeof localStorage === 'undefined') return;
	if (!url?.trim()) localStorage.removeItem(STORAGE_KEY);
	else localStorage.setItem(STORAGE_KEY, url.trim().replace(/\/$/, ''));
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
