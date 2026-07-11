export function formatDateTime(iso: string | null | undefined): string {
	if (!iso) return 'Never';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return 'Invalid date';
	return new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	}).format(date);
}

export function formatDateOnly(iso: string | null | undefined): string {
	if (!iso) return 'None';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

export function formatBytes(bytes: number | null | undefined): string {
	const value = bytes ?? 0;
	if (value < 1024) return `${value} B`;
	const units = ['KB', 'MB', 'GB', 'TB'];
	let current = value / 1024;
	for (const unit of units) {
		if (current < 1024) return `${current.toFixed(current >= 10 ? 0 : 1)} ${unit}`;
		current /= 1024;
	}
	return `${current.toFixed(1)} PB`;
}

export function compactNumber(value: number | null | undefined): string {
	return new Intl.NumberFormat(undefined, { notation: 'compact' }).format(value ?? 0);
}

export function truncateMiddle(value: string, max = 64): string {
	if (value.length <= max) return value;
	const edge = Math.max(8, Math.floor((max - 3) / 2));
	return `${value.slice(0, edge)}...${value.slice(-edge)}`;
}
