/**
 * The server's rule for one segment of a vault path (Go `SanitizePath`):
 * letters, marks and numbers of any script, ".", "_", "-" and the space
 * (U+0020), with no space at either end. Anything else is a 400 there, not a
 * rewrite, so a name the user typed is made legal here first.
 *
 * - Unicode NFC, the form the server stores: `café` typed with a combining
 *   accent and `café` precomposed are the same name.
 * - Any whitespace (a tab, a no-break space, a line break) is one space.
 * - Other characters become "-", or a space when they sat next to one
 *   (`Plans 🚀 2027` → `Plans 2027`, `a/b` → `a-b`).
 * - No space, "-" or "." at either end: no hidden file, no empty name.
 *
 * Returns "" when nothing legal is left.
 */
export function vaultNameStem(raw: string): string {
	return raw
		.normalize('NFC')
		.replace(/\s*[^\p{L}\p{M}\p{N}._\s-]+\s*/gu, (run) => (/\s/.test(run) ? ' ' : '-'))
		.replace(/\s+/g, ' ')
		.replace(/-{2,}/g, '-')
		.replace(/^[-. ]+|[-. ]+$/g, '');
}

/**
 * The longest segment, in UTF-8 bytes, a name built here may make. Filesystems
 * cap a name at 255 bytes; this leaves room for what the server or a sync
 * client adds to one (a conflict suffix, a numbered copy).
 */
export const MAX_SEGMENT_BYTES = 199;

/** The server's cap on a whole vault path, in characters. */
export const MAX_PATH_CHARACTERS = 512;

/**
 * Whether `name` is a segment the server takes as it is (see `vaultNameStem`),
 * with at least one letter, mark or number in it: `.` or `-` alone is legal
 * there but names nothing.
 */
export function isVaultSegment(name: string): boolean {
	return (
		/^[\p{L}\p{M}\p{N}._ -]+$/u.test(name) &&
		/[\p{L}\p{M}\p{N}]/u.test(name) &&
		!name.startsWith(' ') &&
		!name.endsWith(' ')
	);
}

/** The UTF-8 length of `text`, without allocating it. */
export function utf8Length(text: string): number {
	let bytes = 0;
	for (const char of text) {
		const cp = char.codePointAt(0) ?? 0;
		bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
	}
	return bytes;
}

/**
 * `stem` cut to at most `maxBytes` of UTF-8 and `maxChars` code points. It is
 * cut between code points, never inside a surrogate pair, and a cut end loses
 * any "-", "." or space it was left with. An uncut stem is returned as it is.
 */
export function clampName(stem: string, maxBytes: number, maxChars = Infinity): string {
	let out = '';
	let bytes = 0;
	let chars = 0;
	for (const char of stem) {
		const size = utf8Length(char);
		if (bytes + size > maxBytes || chars + 1 > maxChars) {
			return out.replace(/[-. ]+$/g, '');
		}
		out += char;
		bytes += size;
		chars += 1;
	}
	return stem;
}

const MARKDOWN_EXTENSION = /\.(md|markdown)$/i;

/** `.png` for `photo.png`, "" for `notes` or `.hidden`. */
function extensionOf(basename: string): string {
	const dot = basename.lastIndexOf('.');
	return dot > 0 ? basename.slice(dot) : '';
}

/**
 * What a name typed in a rename field asks for, against the file at `path`:
 * - `unchanged` when the typed name is the current one, once both are trimmed
 *   and in NFC: a field focused and left never renames. That covers a legacy
 *   name stored in NFD, and names the server takes but `vaultNameStem` would
 *   tidy (`a--b`, two spaces, a leading "-", `.hidden`).
 * - `invalid` when nothing usable is left (`??`, only spaces).
 * - `rename` with the new path otherwise. The folder and extension stay: a
 *   typed extension is dropped when it is the file's own (`.md` and
 *   `.markdown` count as one), and put back. A name the server takes is kept
 *   as typed (trimmed, NFC); any other goes through `vaultNameStem`.
 */
export type RenameTarget =
	| { kind: 'unchanged' }
	| { kind: 'invalid' }
	| { kind: 'rename'; path: string };

export function renameTarget(path: string, name: string): RenameTarget {
	const slash = path.lastIndexOf('/');
	const folder = path.slice(0, slash + 1);
	const basename = path.slice(slash + 1);
	const ext = extensionOf(basename);
	const current = basename.slice(0, basename.length - ext.length).normalize('NFC');

	let typed = name.trim().normalize('NFC');
	// Compared before an extension is dropped: a title field shows `x.md` for
	// `x.md.md`, a dialog shows the whole basename, and a stored name may end
	// in a space before its extension (`a .md`) that the field trims.
	const stems = [current, current.trimEnd()];
	if ([...stems, basename.normalize('NFC').trim()].includes(typed)) return { kind: 'unchanged' };
	if (MARKDOWN_EXTENSION.test(ext) && MARKDOWN_EXTENSION.test(typed)) {
		typed = typed.replace(MARKDOWN_EXTENSION, '').trimEnd();
	} else if (ext && typed.toLowerCase().endsWith(ext.toLowerCase())) {
		typed = typed.slice(0, typed.length - ext.length).trimEnd();
	}
	if (!typed) return { kind: 'invalid' };
	if (stems.includes(typed)) return { kind: 'unchanged' };

	const stem = isVaultSegment(typed) ? typed : vaultNameStem(typed);
	if (!stem) return { kind: 'invalid' };
	if (stems.includes(stem)) return { kind: 'unchanged' };
	return { kind: 'rename', path: `${folder}${stem}${ext || '.md'}` };
}

/** `inbox/old-name.md` + "New name" → `inbox/New name.md`. Null if unchanged or empty. */
export function renamedPath(path: string, name: string): string | null {
	const target = renameTarget(path, name);
	return target.kind === 'rename' ? target.path : null;
}

/** The editable name shown for a path: `inbox/Weekly sync.md` → `Weekly sync`. */
export function editableName(path: string): string {
	return (path.split('/').pop() ?? path).replace(MARKDOWN_EXTENSION, '');
}

/**
 * The file a link names. The server stores paths in NFC, so the link is put in
 * NFC first; a file stored before that rule keeps its own bytes, so the link
 * as written is tried next, then the two compared in NFC.
 */
export function findByPath<T extends { path: string }>(
	files: readonly T[],
	path: string
): T | undefined {
	const nfc = path.normalize('NFC');
	return (
		files.find((file) => file.path === nfc) ??
		files.find((file) => file.path === path) ??
		files.find((file) => file.path.normalize('NFC') === nfc)
	);
}
