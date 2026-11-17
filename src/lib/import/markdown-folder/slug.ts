/**
 * The server's bulk-import naming rules, ported so the dry run can say where
 * every note will land before anything is sent.
 *
 * Mirrors `LuminaVaultServerV2`:
 *  - `spaceSlug`      ← `imports.Slugify` (internal/modules/imports/service.go)
 *  - `slugifySegment` ← `vaultfiles.SlugifySegment` (internal/vaultfiles/slug.go)
 *  - `safePath`       ← `imports.SafePath` (internal/modules/imports/ingest.go)
 *  - `pathExtension`  ← `vaultfiles.PathExtension`, for one path component
 *
 * The server walks grapheme clusters (Swift Characters) and treats one as a
 * letter or number by its first code point, so this does the same with
 * `Intl.Segmenter`. The server's answer is still the truth: the response
 * carries every `savedPath`, and the report shows those, not these.
 * `slug.test.ts` and the Go `TestSlugVectors` pin the same table.
 */

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function graphemes(s: string): string[] {
	return Array.from(segmenter.segment(s), (part) => part.segment);
}

/** `vaultfiles.Lowercased`: Go's ToLower after mapping İ like Swift does. */
function lowercased(s: string): string {
	return s.replaceAll('İ', 'i̇').toLowerCase();
}

const ALPHABETIC = /^\p{Alphabetic}/u;
const NUMBER = /^\p{N}$/u;

/** `swiftstr.IsLetterOrNumber`, on one grapheme. */
function isLetterOrNumber(grapheme: string): boolean {
	if (ALPHABETIC.test(grapheme)) return true;
	return Array.from(grapheme).length === 1 && NUMBER.test(grapheme);
}

function slugCharacters(s: string, keep: (g: string) => boolean): string[] {
	const out: string[] = [];
	let lastDash = false;
	for (const g of graphemes(lowercased(s))) {
		if (keep(g)) {
			out.push(g);
			lastDash = false;
		} else if (!lastDash) {
			out.push('-');
			lastDash = true;
		}
	}
	while (out[0] === '-') out.shift();
	while (out.at(-1) === '-') out.pop();
	return out;
}

/** The Space a folder name becomes: at most 31 characters, `imported` if under 2. */
export function spaceSlug(name: string): string {
	const out = slugCharacters(name, isLetterOrNumber).slice(0, 31);
	return out.length < 2 ? 'imported' : out.join('');
}

/** One path segment: letters, numbers, `.` and `_` kept, at most 80, `x` if empty. */
export function slugifySegment(s: string): string {
	const out = slugCharacters(s, (g) => isLetterOrNumber(g) || g === '.' || g === '_').slice(0, 80);
	return out.length === 0 ? 'x' : out.join('');
}

/**
 * The extension of one path component, as NSString reads it: none for a
 * leading dot (`.draft`) or a trailing one.
 */
export function pathExtension(name: string): string {
	const dot = name.lastIndexOf('.');
	if (dot <= 0 || dot === name.length - 1) return '';
	return name.slice(dot + 1);
}

export function deleteExtension(name: string): string {
	const ext = pathExtension(name);
	return ext ? name.slice(0, name.length - ext.length - 1) : name;
}

/** Where a file at `path` inside a Space with slug `slug` is written. */
export function safePath(slug: string, path: string): string {
	const parts = path.split('/').filter((p) => p !== '' && p !== '.' && p !== '..');
	if (parts.length === 0) return `${slug}/note.md`;
	const segments = parts.map((part, index) =>
		index === parts.length - 1
			? `${slugifySegment(deleteExtension(part))}.md`
			: slugifySegment(part)
	);
	return [slug, ...segments].join('/');
}
