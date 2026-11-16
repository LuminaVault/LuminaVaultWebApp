/**
 * Backlog E5.3: `[[` suggestions in the note editor. Pure helpers; the
 * CodeMirror glue is in `wikilink-extension.ts`.
 *
 * Typing `[[` lists notes (from `GET /v1/vault/files?q=`); typing `#` after a
 * note name lists that note's headings. Accepting one writes an
 * Obsidian-style link: `[[Note]]` or `[[Note#Heading]]`.
 */

/** Where the cursor sits inside an unfinished `[[…`. */
export interface WikilinkContext {
	/** Offset in the line just after `[[`. */
	start: number;
	/** Text typed after `[[`, up to the cursor. */
	query: string;
	/** Set once `#` is typed: the note part and the heading prefix. */
	note?: string;
	heading?: string;
}

/**
 * The open wikilink the cursor is in, or null. `lineBefore` is the line's
 * text up to the cursor. Stops at `]]`, at `|` (an alias is free text) and
 * at a newline.
 */
export function wikilinkContext(lineBefore: string): WikilinkContext | null {
	const open = lineBefore.lastIndexOf('[[');
	if (open < 0) return null;
	const query = lineBefore.slice(open + 2);
	if (query.includes(']]') || query.includes('|') || query.includes('[')) return null;
	if (query.length > 120) return null;
	const hash = query.indexOf('#');
	if (hash < 0) return { start: open + 2, query };
	return { start: open + 2, query, note: query.slice(0, hash), heading: query.slice(hash + 1) };
}

/** `notes/Weekly sync.md` → `Weekly sync`. */
export function noteName(path: string): string {
	return (path.split('/').pop() ?? path).replace(/\.(md|markdown)$/i, '');
}

export interface NoteOption {
	/** What the link will say: the note name, or its path when names clash. */
	label: string;
	/** The folder, shown beside the name. */
	detail: string;
	path: string;
}

const MARKDOWN = /\.(md|markdown)$/i;

/**
 * Markdown files ranked for `query`: names that start with it, then names that
 * contain it, then paths that contain it. Names shared by two notes link by
 * path (without the extension), so the link resolves to one note.
 */
export function rankNotes(paths: string[], query: string, limit = 8): NoteOption[] {
	const q = query.trim().toLowerCase();
	const notes = [...new Set(paths.filter((p) => MARKDOWN.test(p)))];
	const nameCount = new Map<string, number>();
	for (const p of notes) {
		const n = noteName(p).toLowerCase();
		nameCount.set(n, (nameCount.get(n) ?? 0) + 1);
	}
	const score = (p: string): number => {
		if (!q) return 0;
		const name = noteName(p).toLowerCase();
		if (name.startsWith(q)) return 0;
		if (name.includes(q)) return 1;
		if (p.toLowerCase().includes(q)) return 2;
		return -1;
	};
	return notes
		.map((p) => ({ p, s: score(p) }))
		.filter(({ s }) => s >= 0)
		.sort((a, b) => a.s - b.s || noteName(a.p).localeCompare(noteName(b.p)))
		.slice(0, limit)
		.map(({ p }) => {
			const name = noteName(p);
			const unique = nameCount.get(name.toLowerCase()) === 1;
			const slash = p.lastIndexOf('/');
			return {
				label: unique ? name : p.replace(MARKDOWN, ''),
				detail: slash > 0 ? p.slice(0, slash) : '',
				path: p
			};
		});
}

/** ATX headings outside fenced code, in order, without trailing `#`s. */
export function headingsOf(markdown: string): string[] {
	const out: string[] = [];
	let fence: string | null = null;
	for (const line of markdown.split('\n')) {
		const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
		if (f) {
			if (fence === null) fence = f[1][0];
			else if (f[1][0] === fence) fence = null;
			continue;
		}
		if (fence) continue;
		const h = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
		if (h && h[1]) out.push(h[1]);
	}
	return out;
}

/** Headings that start with, then contain, `prefix`; first occurrence only. */
export function rankHeadings(headings: string[], prefix: string, limit = 8): string[] {
	const q = prefix.trim().toLowerCase();
	const unique = [...new Set(headings)];
	if (!q) return unique.slice(0, limit);
	const starts = unique.filter((h) => h.toLowerCase().startsWith(q));
	const contains = unique.filter(
		(h) => !h.toLowerCase().startsWith(q) && h.toLowerCase().includes(q)
	);
	return [...starts, ...contains].slice(0, limit);
}

/**
 * The text that replaces everything from `ctx.start` to the cursor, and
 * whether `]]` must be added (it isn't when the line already closes the link).
 */
export function completionText(target: string, lineAfter: string): string {
	return lineAfter.startsWith(']]') ? target : `${target}]]`;
}
