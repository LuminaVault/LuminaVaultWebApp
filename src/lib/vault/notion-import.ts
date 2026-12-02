/**
 * Notion export import (backlog E7.3).
 *
 * The wire shape is fixed by the "Wire contract" section of
 * `docs/superpowers/specs/2026-11-18-e7-notion-import.md` (lumina repo root),
 * so server, web and iOS could be built in parallel. The op (`vaultImportNotion`)
 * is not in the generated types yet; when it lands there, replace the local
 * types below with `components['schemas']['VaultNotionImportReport']`.
 */

import type { ApiClient } from '#lib/api/client.js';
import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import { queryString } from '#lib/parity/endpoints.js';
import { serverReason } from './properties';

/** The server answers 413 above this; refusing here saves the upload. */
export const NOTION_MAX_ZIP_BYTES = 200 * 1024 * 1024;
export const NOTION_DEFAULT_SPACE = 'Notion';

export type NotionFileKind = 'page' | 'row' | 'attachment' | 'database' | 'other';
export type NotionFileStatus =
	| 'imported'
	| 'updated'
	| 'unchanged'
	| 'exists'
	| 'empty'
	| 'tooLarge'
	| 'hidden'
	| 'unsupported'
	| 'failed'
	| 'planned';

export interface NotionImportFile {
	entry: string;
	savedPath?: string;
	kind: NotionFileKind;
	status: NotionFileStatus;
}

export interface NotionImportReport {
	dryRun: boolean;
	/** Absent on a dry run when the Space does not exist yet. */
	spaceId?: string;
	spaceSlug: string;
	pages: number;
	databases: number;
	rows: number;
	attachments: number;
	written: number;
	skipped: number;
	failed: number;
	links: {
		resolved: number;
		external: number;
		unresolved: number;
		/** At most 50 entries. */
		unresolvedList: { page: string; target: string }[];
	};
	columns: { database: string; name: string; type: string }[];
	/** `id` is absent on a dry run. */
	views: { id?: string; name: string; folder: string }[];
	collisions: { from: string; to: string }[];
	/** At most 5,000 entries. */
	files: NotionImportFile[];
	warnings: string[];
}

export type NotionOnConflict = 'skip' | 'overwrite';

export interface NotionImportOptions {
	space: string;
	dryRun: boolean;
	onConflict?: NotionOnConflict;
	signal?: AbortSignal;
}

/** A message when the picked file cannot be sent, `null` when it can. */
export function validateNotionZip(file: { name: string; size: number }): string | null {
	// By extension, not `file.type`: browsers report a ZIP's type differently
	// per OS, and often as an empty string.
	if (!/\.zip$/i.test(file.name)) {
		return `${file.name} is not a .zip file. In Notion, use Export → Markdown & CSV and pick the ZIP it downloads.`;
	}
	if (file.size === 0) return `${file.name} is empty.`;
	if (file.size > NOTION_MAX_ZIP_BYTES) {
		return `${file.name} is ${Math.ceil(file.size / 1_048_576)} MB. The limit is 200 MB: export fewer pages at a time, or leave out files.`;
	}
	return null;
}

export function notionImportPath(options: Omit<NotionImportOptions, 'signal'>): string {
	const query = new URLSearchParams({
		space: options.space.trim(),
		dryRun: String(options.dryRun),
		onConflict: options.onConflict ?? 'skip'
	});
	// `queryString`: a Space named `Work & Life` must not arrive as `Work+&+Life`.
	return `/v1/vault/import/notion?${queryString(query)}`;
}

/** Sends the ZIP as the raw body. With `dryRun` nothing is written. */
export async function importNotion(
	api: Pick<ApiClient, 'request'>,
	zip: Blob,
	options: NotionImportOptions
): Promise<NotionImportReport> {
	const raw = await api.request<Partial<NotionImportReport>>(notionImportPath(options), {
		method: 'POST',
		rawBody: zip,
		headers: { 'Content-Type': 'application/zip' },
		// Already camelCase, and entry names and paths must stay as sent.
		responseKeys: 'asIs',
		signal: options.signal
	});
	return normalizeNotionReport(raw, options.dryRun);
}

/**
 * Fills what a Go encoder may leave out: a nil slice is `null` on the wire and
 * an `omitempty` count is missing, and neither should blank the report screen.
 */
export function normalizeNotionReport(
	raw: Partial<NotionImportReport>,
	dryRun: boolean
): NotionImportReport {
	const links: Partial<NotionImportReport['links']> = raw.links ?? {};
	return {
		dryRun: raw.dryRun ?? dryRun,
		spaceId: raw.spaceId || undefined,
		spaceSlug: raw.spaceSlug ?? '',
		pages: raw.pages ?? 0,
		databases: raw.databases ?? 0,
		rows: raw.rows ?? 0,
		attachments: raw.attachments ?? 0,
		written: raw.written ?? 0,
		skipped: raw.skipped ?? 0,
		failed: raw.failed ?? 0,
		links: {
			resolved: links.resolved ?? 0,
			external: links.external ?? 0,
			unresolved: links.unresolved ?? 0,
			unresolvedList: links.unresolvedList ?? []
		},
		columns: raw.columns ?? [],
		views: raw.views ?? [],
		collisions: raw.collisions ?? [],
		files: raw.files ?? [],
		warnings: raw.warnings ?? []
	};
}

/** The statuses the server explains in its own words. */
const SERVER_WORDED = new Set([400, 413, 507]);

export function notionImportErrorMessage(error: unknown): string {
	if (isAPIError(error)) {
		if (error.kind === 'httpError' && SERVER_WORDED.has(error.statusCode)) {
			return serverReason(error.data) ?? apiErrorMessage(error);
		}
		return apiErrorMessage(error);
	}
	return error instanceof Error && error.message
		? error.message
		: 'Could not import the Notion export.';
}

/** Statuses that mean a file did not (or will not) end up in the vault. */
export const NOTION_LEFT_OUT_LABELS: Partial<Record<NotionFileStatus, string>> = {
	tooLarge: 'Too large',
	unsupported: 'Not a supported file type',
	hidden: 'Hidden or system file',
	empty: 'Empty',
	exists: 'Already in the vault (kept yours)',
	unchanged: 'Already in the vault, unchanged',
	failed: 'Failed'
};

export interface NotionLeftOutGroup {
	status: NotionFileStatus;
	label: string;
	entries: string[];
}

/** The files left out, grouped by reason, in the order of the labels above. */
export function notionLeftOut(files: NotionImportFile[]): NotionLeftOutGroup[] {
	const groups: NotionLeftOutGroup[] = [];
	for (const [status, label] of Object.entries(NOTION_LEFT_OUT_LABELS)) {
		const entries = files.filter((file) => file.status === status).map((file) => file.entry);
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- keys of the record above
		if (entries.length) groups.push({ status: status as NotionFileStatus, label, entries });
	}
	return groups;
}

/** Columns grouped by their database, in first-seen order. */
export function notionColumnsByDatabase(
	columns: NotionImportReport['columns']
): { database: string; columns: { name: string; type: string }[] }[] {
	const byDatabase = new Map<string, { name: string; type: string }[]>();
	for (const column of columns) {
		const list = byDatabase.get(column.database) ?? [];
		list.push({ name: column.name, type: column.type });
		byDatabase.set(column.database, list);
	}
	return [...byDatabase].map(([database, list]) => ({ database, columns: list }));
}
