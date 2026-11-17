import type { components } from '#lib/types/generated/api.js';

/**
 * Year and month in review (`GET /v1/me/recap/period`). Pure helpers: which
 * cards to play, how long each lasts, and the words around the numbers.
 */
export type PeriodRecap = components['schemas']['PeriodRecapResponse'];
export type RecapCardKind = components['schemas']['RecapCardKind'];
export type RecapPeriodKind = components['schemas']['RecapPeriodKind'];
export type RecapPersona = components['schemas']['RecapPersona'];
export type RecapBucket = components['schemas']['RecapBucketDTO'];

export interface RecapRequest {
	period: RecapPeriodKind;
	year: number;
	month?: number;
}

const knownKinds: ReadonlySet<string> = new Set<RecapCardKind>([
	'intro',
	'captures',
	'peak',
	'rhythm',
	'topics',
	'chats',
	'skills',
	'streak',
	'achievements',
	'themes',
	'summary'
]);

/**
 * The deck to play: the server's `order`, minus kinds this build does not
 * know and kinds whose card is missing. `intro` and `summary` carry no
 * payload of their own.
 */
export function playableCards(recap: PeriodRecap): RecapCardKind[] {
	if (!recap.available) return [];
	return recap.order.filter((kind): kind is RecapCardKind => {
		if (!knownKinds.has(kind)) return false;
		if (kind === 'intro' || kind === 'summary') return true;
		return recap[kind] != null;
	});
}

export const CARD_MS = 5000;
export const THEMES_CARD_MS = 7000;

export function cardDuration(kind: RecapCardKind): number {
	return kind === 'themes' ? THEMES_CARD_MS : CARD_MS;
}

const monthNames = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** `2026` or `March 2026`. */
export function periodName(recap: Pick<PeriodRecap, 'period' | 'year' | 'month'>): string {
	if (recap.period === 'month' && recap.month) {
		return `${monthNames[recap.month - 1]} ${recap.year}`;
	}
	return String(recap.year);
}

/** `2026-03` → `March`, `2026-03-14` → `14 March`. */
export function bucketName(key: string): string {
	const [, month, day] = key.split('-').map(Number);
	const name = monthNames[(month ?? 1) - 1] ?? key;
	return day ? `${day} ${name}` : name;
}

export function weekdayName(isoWeekday: number): string {
	return weekdayNames[isoWeekday - 1] ?? '';
}

export const personaCopy: Record<RecapPersona, { title: string; line: string }> = {
	earlyBird: { title: 'Early bird', line: 'Your best thinking happened before 10am.' },
	daytime: { title: 'Daytime thinker', line: 'You did your best work in daylight.' },
	evening: { title: 'Evening thinker', line: 'Your ideas came alive after work.' },
	nightOwl: { title: 'Night owl', line: 'Your best ideas showed up after dark.' },
	balanced: { title: 'All-day thinker', line: 'You showed up whenever an idea did.' }
};

function isPersona(persona: string | undefined): persona is RecapPersona {
	return persona !== undefined && Object.hasOwn(personaCopy, persona);
}

export function personaFor(persona: string | undefined) {
	return isPersona(persona) ? personaCopy[persona] : personaCopy.balanced;
}

/** `+40%`, `−12%`, or null when there is nothing to compare with. */
export function deltaLabel(current: number, previous: number): string | null {
	if (previous <= 0) return null;
	const change = Math.round(((current - previous) / previous) * 100);
	if (change === 0) return 'Same as before';
	return change > 0 ? `+${change}%` : `−${Math.abs(change)}%`;
}

/** `8am`, `12pm`, `11pm`. */
export function hourLabel(hour: number): string {
	const suffix = hour < 12 ? 'am' : 'pm';
	const twelve = hour % 12 === 0 ? 12 : hour % 12;
	return `${twelve}${suffix}`;
}

/** Bar heights 0…1 for a series, so the tallest bar fills the card. */
export function normalise(values: number[]): number[] {
	const max = Math.max(0, ...values);
	return values.map((value) => (max === 0 ? 0 : value / max));
}

/** Total memories in the period: captures plus learned. */
export function memoriesTotal(recap: PeriodRecap): number {
	return (recap.captures?.captures ?? 0) + (recap.captures?.learned ?? 0);
}

/** The model's themes when written, else the counted sentence. */
export function themesText(recap: PeriodRecap): { headline: string | null; sentence: string } {
	const themes = recap.themes;
	if (themes?.status === 'ready' && themes.sentence) {
		return { headline: themes.headline ?? null, sentence: themes.sentence };
	}
	return { headline: null, sentence: themes?.fallbackSentence ?? '' };
}

export function unavailableCopy(
	reason: string | undefined,
	recap: Pick<PeriodRecap, 'period'>
): string {
	const span = recap.period === 'month' ? 'month' : 'year';
	switch (reason) {
		case 'periodInFuture':
			return `That ${span} hasn't started yet.`;
		case 'beforeAccount':
			return `That ${span} ended before you joined Lumina.`;
		default:
			return `Not enough happened this ${span} for a recap yet. Save a few more memories and check back.`;
	}
}

/** The request for `now`'s period, in the browser's own calendar. */
export function currentRequest(period: RecapPeriodKind, now: Date = new Date()): RecapRequest {
	return period === 'month'
		? { period, year: now.getFullYear(), month: now.getMonth() + 1 }
		: { period, year: now.getFullYear() };
}

/** The previous period: last month, or last year. */
export function previousRequest(request: RecapRequest): RecapRequest {
	if (request.period === 'year') return { period: 'year', year: request.year - 1 };
	const month = request.month ?? 1;
	return month === 1
		? { period: 'month', year: request.year - 1, month: 12 }
		: { period: 'month', year: request.year, month: month - 1 };
}
