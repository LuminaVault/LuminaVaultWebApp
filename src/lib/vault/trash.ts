/**
 * Trash helpers for the web Trash view (backlog E3.3). The server keeps a
 * deleted file for 30 days (`VaultTrashPurge`), then removes it for good.
 */
import type { VaultTrashItem } from '#lib/parity/types.js';

export const TRASH_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days until the purge removes the item; never below zero. */
export function daysLeft(deletedAt: string, now: Date = new Date()): number {
	const deleted = Date.parse(deletedAt);
	if (Number.isNaN(deleted)) return TRASH_RETENTION_DAYS;
	const left = Math.ceil((deleted + TRASH_RETENTION_DAYS * DAY_MS - now.getTime()) / DAY_MS);
	return Math.max(0, left);
}

export function daysLeftLabel(deletedAt: string, now: Date = new Date()): string {
	const days = daysLeft(deletedAt, now);
	if (days <= 1) return 'Deleted for good within a day';
	return `Deleted for good in ${days} days`;
}

/** What to tell the user after a restore: the server may pick a new name. */
export function restoredMessage(item: Pick<VaultTrashItem, 'path'>, restoredPath: string): string {
	return restoredPath === item.path ? `Restored ${restoredPath}` : `Restored as ${restoredPath}`;
}

/** The trash item a just-deleted path became: the newest with that path. */
export function newestForPath(items: VaultTrashItem[], path: string): VaultTrashItem | undefined {
	return items
		.filter((item) => item.path === path)
		.sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt))[0];
}
