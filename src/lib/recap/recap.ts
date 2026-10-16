/**
 * The pure half of the recap: what the strip, the dialog and the share card
 * all compute from one `MeRecapResponse`.
 *
 * Kept free of Svelte and of the session store so it is cheap to test and
 * cheap to share: the share card is drawn from the same bar geometry the
 * dialog shows, so the picture someone posts is the chart they looked at.
 *
 * Dates. `start`, `end` and `daily[].date` are *local calendar days* in the
 * user's timezone (`yyyy-MM-dd`), cut on the server. `new Date('2026-10-09')`
 * parses that as UTC midnight, which west of Greenwich is the evening of the
 * 8th — the range would read "Oct 8 – Oct 14". `parseLocalDate` builds the
 * day from its parts instead, so it never passes through UTC.
 */

import type { components } from '#lib/types/generated/api.js';

export type MeRecap = components['schemas']['MeRecapResponse'];
export type RecapDay = components['schemas']['RecapDayDTO'];
export type RecapTotals = components['schemas']['RecapTotalsDTO'];
export type RecapHighlight = components['schemas']['RecapHighlightDTO'];
export type RecapRange = MeRecap['range'];

export type SeriesKey = 'captures' | 'learned' | 'asked' | 'reviewed';

export interface Series {
	key: SeriesKey;
	label: string;
	/** A theme token, so the dialog follows light and dark. */
	color: string;
}

/** Bottom to top in a stacked bar, and left to right in the legend. */
export const SERIES: readonly Series[] = [
	{ key: 'captures', label: 'Captures', color: 'var(--lv-recap-captures)' },
	{ key: 'learned', label: 'Learned', color: 'var(--lv-recap-learned)' },
	{ key: 'asked', label: 'Asked', color: 'var(--lv-recap-asked)' },
	{ key: 'reviewed', label: 'Reviewed', color: 'var(--lv-recap-reviewed)' }
];

export function dayTotal(day: Pick<RecapDay, SeriesKey>): number {
	return day.captures + day.learned + day.asked + day.reviewed;
}

/** `yyyy-MM-dd` as that calendar day, local midnight. Never via UTC. */
export function parseLocalDate(value: string): Date {
	const [year, month, day] = value.split('-').map(Number);
	if (!year || !month || !day) return new Date(Number.NaN);
	return new Date(year, month - 1, day);
}

/**
 * "Oct 9 – Oct 15". The year appears only when the range spans two, since a
 * recap is always recent.
 */
export function formatRange(start: string, end: string, locale?: string): string {
	const from = parseLocalDate(start);
	const to = parseLocalDate(end);
	const options: Intl.DateTimeFormatOptions =
		from.getFullYear() === to.getFullYear()
			? { month: 'short', day: 'numeric' }
			: { month: 'short', day: 'numeric', year: 'numeric' };
	const format = new Intl.DateTimeFormat(locale, options);
	return `${format.format(from)} – ${format.format(to)}`;
}

/** "Mon, Oct 12" — the label over a selected day's breakdown. */
export function formatDay(date: string, locale?: string): string {
	return new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		month: 'short',
		day: 'numeric'
	}).format(parseLocalDate(date));
}

export interface Delta {
	/** `+3`, `−2`, or `0`. A real minus sign, not a hyphen. */
	text: string;
	direction: 'up' | 'down' | 'flat';
}

/** This period against the one before it. */
export function formatDelta(current: number, previous: number): Delta {
	const diff = current - previous;
	if (diff > 0) return { text: `+${diff}`, direction: 'up' };
	if (diff < 0) return { text: `−${Math.abs(diff)}`, direction: 'down' };
	return { text: '0', direction: 'flat' };
}

/** The hint under a metric tile: "+3 vs previous 7 days". */
export function deltaHint(current: number, previous: number, range: RecapRange): string {
	const days = range === '30d' ? 30 : 7;
	const delta = formatDelta(current, previous);
	if (delta.direction === 'flat') return `Same as previous ${days} days`;
	return `${delta.text} vs previous ${days} days`;
}

export function rangeTitle(range: RecapRange): string {
	return range === '30d' ? 'Last 30 days' : 'Last 7 days';
}

export function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

/** "Oct 12: 3 captures, 1 learned, 2 asked, 0 reviewed" — a bar's accessible name. */
export function dayAriaLabel(day: RecapDay, locale?: string): string {
	const parts = SERIES.map((series) => `${day[series.key]} ${series.label.toLowerCase()}`);
	return `${formatDay(day.date, locale)}: ${parts.join(', ')}`;
}

export interface BarSegment {
	key: SeriesKey;
	y: number;
	height: number;
}

export interface Bar {
	index: number;
	day: RecapDay;
	x: number;
	width: number;
	total: number;
	segments: BarSegment[];
}

/**
 * Stacked-bar geometry in plain user units: one bar per day, segments
 * bottom-up in `SERIES` order, scaled to the busiest day. Empty days get no
 * segments, so the chart shows the gap instead of a misleading sliver.
 */
export function stackedBars(
	daily: readonly RecapDay[],
	width: number,
	height: number,
	gapRatio = 0.25
): Bar[] {
	if (daily.length === 0) return [];
	const max = Math.max(1, ...daily.map(dayTotal));
	const slot = width / daily.length;
	const barWidth = slot * (1 - gapRatio);
	return daily.map((day, index) => {
		let cursor = height;
		const segments: BarSegment[] = [];
		for (const series of SERIES) {
			const value = day[series.key];
			if (value <= 0) continue;
			const segmentHeight = (value / max) * height;
			cursor -= segmentHeight;
			segments.push({ key: series.key, y: cursor, height: segmentHeight });
		}
		return {
			index,
			day,
			x: index * slot + (slot - barWidth) / 2,
			width: barWidth,
			total: dayTotal(day),
			segments
		};
	});
}

/** Whether a highlight points at a memory the Memories page can open. */
export function highlightIsMemory(highlight: RecapHighlight): boolean {
	return (
		highlight.kind === 'decision' ||
		highlight.kind === 'preference' ||
		highlight.kind === 'mostRevisited'
	);
}

/** The small label over a highlight. Unknown kinds are read as `unknown`, per the spec. */
export function highlightLabel(kind: string): string {
	switch (kind) {
		case 'decision':
			return 'Decision';
		case 'preference':
			return 'Preference';
		case 'achievement':
			return 'Achievement';
		case 'mostRevisited':
			return 'Most revisited';
		default:
			return 'Highlight';
	}
}
