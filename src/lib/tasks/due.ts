/** When a todo is due: between the server's timestamp and the day a person picked. */
import { formatDateTime } from '#lib/parity/format.js';
import type { Todo } from '#lib/parity/types.js';

const MIDNIGHT_UTC = /T00:00(:00(\.0+)?)?Z$/;

/** The server keeps a date without a time as midnight UTC. */
export function dueAtFromDay(day: string): string {
	return `${day}T00:00:00Z`;
}

function localDay(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The day a todo is due, `YYYY-MM-DD`: what a date input wants. */
export function dueDay(dueAt: string): string {
	return MIDNIGHT_UTC.test(dueAt) ? dueAt.slice(0, 10) : localDay(new Date(dueAt));
}

/** The same todo on another day. One with a time keeps its time. */
export function moveDue(dueAt: string | undefined, day: string): string {
	if (!dueAt || MIDNIGHT_UTC.test(dueAt)) return dueAtFromDay(day);
	const [year, month, date] = day.split('-').map(Number);
	const moved = new Date(dueAt);
	moved.setFullYear(year, month - 1, date);
	return moved.toISOString().replace(/\.\d+Z$/, 'Z');
}

/** Soonest day first, undated last. By day, because a plain day carries no time to compare. */
export function byDue(a: Todo, b: Todo): number {
	if (!a.dueAt || !b.dueAt) return Number(!a.dueAt) - Number(!b.dueAt);
	return dueDay(a.dueAt).localeCompare(dueDay(b.dueAt)) || a.dueAt.localeCompare(b.dueAt);
}

/** Read in UTC when it is a plain day, or it slips to the day before west of London. */
export function dueLabel(dueAt: string, locale?: string): string {
	if (!MIDNIGHT_UTC.test(dueAt)) {
		return locale
			? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
					new Date(dueAt)
				)
			: formatDateTime(dueAt);
	}
	return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(dueAt)
	);
}

export function isOverdue(todo: Todo, now = new Date()): boolean {
	return !todo.done && Boolean(todo.dueAt) && dueDay(todo.dueAt as string) < localDay(now);
}
