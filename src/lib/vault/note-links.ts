import type { VaultLinks } from '#lib/parity/types.js';

export type NoteLinkRow = {
	/** The vault path to open, or `null` when the link points at a note that doesn't exist yet. */
	path: string | null;
	/** What to show: the path, or the raw `[[target]]` text for a missing note. */
	label: string;
	/** How many times the link appears; a note can link to another more than once. */
	count: number;
};

export type NoteLinkGroups = {
	linkedFrom: NoteLinkRow[];
	linksTo: NoteLinkRow[];
	/** Wikilinks whose target note isn't written yet. */
	unresolved: NoteLinkRow[];
};

function tally(rows: Map<string, NoteLinkRow>, key: string, row: Omit<NoteLinkRow, 'count'>) {
	const existing = rows.get(key);
	if (existing) existing.count += 1;
	else rows.set(key, { ...row, count: 1 });
}

/**
 * Groups `GET /v1/vault/links/:id` for the reader: one row per note, sorted by
 * path. A note that links to itself is dropped from both lists, since opening
 * it would go nowhere.
 */
export function groupNoteLinks(links: VaultLinks): NoteLinkGroups {
	const self = links.path;
	const from = new Map<string, NoteLinkRow>();
	const to = new Map<string, NoteLinkRow>();
	const missing = new Map<string, NoteLinkRow>();

	for (const link of links.incoming) {
		const path = link.sourcePath;
		if (!path || path === self) continue;
		tally(from, path, { path, label: path });
	}
	for (const link of links.outgoing) {
		const path = link.targetPath;
		if (path) {
			if (path !== self) tally(to, path, { path, label: path });
		} else {
			const label = link.rawTarget || link.targetSlug;
			tally(missing, label.toLowerCase(), { path: null, label });
		}
	}

	const sorted = (rows: Map<string, NoteLinkRow>) =>
		[...rows.values()].sort((a, b) => a.label.localeCompare(b.label));
	return { linkedFrom: sorted(from), linksTo: sorted(to), unresolved: sorted(missing) };
}
