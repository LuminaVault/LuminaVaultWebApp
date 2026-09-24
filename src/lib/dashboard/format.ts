import { isAPIError, apiErrorMessage } from '#lib/api/errors.js';

/**
 * `fallback` names the thing that failed, for the one case where nothing else
 * is known. Everything above it is the server's own words: a catch block that
 * reaches for its own copy instead is how a 500 reads as "Could not load."
 *
 * `APIError` is a plain union object, not an `Error` subclass, so the
 * `err instanceof Error ? err.message : '…'` shape every catch block wants to
 * write is always false for an API failure and always takes the fallback.
 */
export function friendlyLoadError(error: unknown, fallback = "Couldn't load."): string {
	if (isAPIError(error)) {
		switch (error.kind) {
			case 'unauthorized':
				return 'Session expired — sign in again.';
			case 'networkFailure':
				return 'Network unavailable.';
			default:
				return apiErrorMessage(error);
		}
	}
	if (error instanceof Error && error.message) return error.message;
	return fallback;
}

export function formatRelativeTime(iso: string | undefined | null): string {
	if (!iso) return 'Never';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '—';

	const diffMs = Date.now() - date.getTime();
	const diffMin = Math.floor(diffMs / 60_000);
	if (diffMin < 1) return 'Just now';
	if (diffMin < 60) return `${diffMin}m ago`;
	const diffHr = Math.floor(diffMin / 60);
	if (diffHr < 24) return `${diffHr}h ago`;
	const diffDay = Math.floor(diffHr / 24);
	if (diffDay < 7) return `${diffDay}d ago`;
	return date.toLocaleDateString();
}

export function formatCostCents(cents: number): string {
	if (cents === 0) return '$0.00';
	return `$${(cents / 100).toFixed(2)}`;
}

export function formatTokenCount(tokens: number): string {
	if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
	if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
	return String(tokens);
}

/** XP progress toward next power level — mirrors iOS ProfileStatsHUDView. */
export function powerLevelProgress(powerLevel: number, powerXp: number): number {
	if (powerLevel < 1) return 0;
	const floorXp = (powerLevel - 1) * (powerLevel - 1);
	const nextXp = powerLevel * powerLevel;
	const span = nextXp - floorXp;
	if (span <= 0) return 0;
	return Math.max(0, Math.min(1, (powerXp - floorXp) / span));
}
