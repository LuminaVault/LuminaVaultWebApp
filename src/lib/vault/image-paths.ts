/**
 * Which vault file an image in a note means.
 *
 * Notes come from several places and each writes images its own way: the Notion
 * import writes paths relative to the note, Obsidian writes a bare file name
 * that can be in any folder, and others write a path from the vault's root.
 */
import { isVaultSegment, vaultNameStem } from '#lib/vault/names.js';

/** The image types the server stores. */
const IMAGE_EXTENSION = /\.(?:png|jpe?g|webp|gif|heic|heif)$/i;

export function isImagePath(path: string): boolean {
	return IMAGE_EXTENSION.test(path);
}

export interface ImageReference {
	/** As written in the note, decoded. */
	target: string;
	/** Written as `![[…]]`, where a bare name means "wherever it is". */
	embed: boolean;
}

export interface NotePlace {
	path: string;
	spaceId?: string | null;
}

interface ListedFile {
	path: string;
	spaceId?: string | null;
}

/**
 * `path` with "." and ".." worked out, or null when it leaves the vault or
 * names something the server refuses. A ".." must never reach a request: the
 * browser would fold it into the URL and call another route.
 */
function normalize(path: string): string | null {
	const out: string[] = [];
	for (const segment of path.normalize('NFC').split('/')) {
		if (segment === '' || segment === '.') continue;
		if (segment === '..') {
			if (out.length === 0) return null;
			out.pop();
		} else if (isVaultSegment(segment)) {
			out.push(segment);
		} else {
			return null;
		}
	}
	return out.length > 0 && isImagePath(out[out.length - 1]) ? out.join('/') : null;
}

function folderOf(path: string): string {
	return path.slice(0, path.lastIndexOf('/') + 1);
}

/** Paths to try as they are, likeliest first. */
export function directPaths(reference: ImageReference, note: NotePlace): string[] {
	const { target, embed } = reference;
	if (embed && !target.includes('/')) return [];
	const fromRoot = normalize(target);
	if (target.startsWith('/')) return fromRoot ? [fromRoot] : [];
	const fromNote = normalize(folderOf(note.path) + target);
	const ordered = embed ? [fromRoot, fromNote] : [fromNote, fromRoot];
	return [...new Set(ordered.filter((path) => path !== null))];
}

/**
 * The file name to look for when no path led to it, or null when the target
 * names no image. A name the server would refuse is looked for as it would
 * have been stored.
 */
export function searchName(target: string): string | null {
	const name = (target.split('/').pop() ?? '').trim().normalize('NFC');
	if (!isImagePath(name)) return null;
	if (isVaultSegment(name)) return name;
	const dot = name.lastIndexOf('.');
	const stem = vaultNameStem(name.slice(0, dot));
	return stem ? `${stem}${name.slice(dot)}` : null;
}

/**
 * The listed file called `name`, closest to the note: its folder, then its
 * Space, then anywhere. The search behind `files` matches part of a path, so
 * `my-photo.png` comes back for `photo.png` and is dropped here.
 */
export function closestNamed<File extends ListedFile>(
	files: readonly File[],
	name: string,
	note: NotePlace
): File | null {
	const wanted = name.toLowerCase();
	const named = files.filter(
		(file) => (file.path.split('/').pop() ?? '').normalize('NFC').toLowerCase() === wanted
	);
	const folder = folderOf(note.path);
	return (
		named.find((file) => folderOf(file.path) === folder) ??
		named.find((file) => (file.spaceId ?? null) === (note.spaceId ?? null)) ??
		named[0] ??
		null
	);
}
