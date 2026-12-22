/**
 * The dry run of a markdown-folder import: what goes where, what is left out,
 * and what would clash, worked out before a byte is sent.
 *
 * The shape is source-agnostic. An adapter decides which files a source keeps
 * and how it names them; Obsidian is the only one today, and the Notion import
 * (backlog E7) is meant to be a second adapter over the same plan and runner.
 *
 * Grouping (owner decision, 2026-11-16): each top-level folder becomes its own
 * Space, and notes at the vault root go to a Space named after the vault, the
 * same as the iOS importer. Subfolders are kept inside the Space (the server
 * slugifies every segment).
 *
 * Images go beside the notes: `placeImages` says which Space each one lands in.
 */

import { isImagePath, searchName } from '#lib/vault/image-paths.js';
import { MAX_IMAGE_BYTES } from '#lib/vault/image-upload.js';
import { MAX_SEGMENT_BYTES, utf8Length } from '#lib/vault/names.js';
import { pathExtension, safePath, spaceSlug } from './slug';

/** One file of the picked folder, its path relative to the folder itself. */
export interface SourceFile {
	path: string;
	size: number;
	read(): Promise<string>;
	/** The file itself, for an image. */
	blob?: Blob;
}

export type SkipReason =
	| 'hidden'
	| 'attachment'
	| 'too-large'
	| 'empty'
	| 'image-too-large'
	| 'image-name'
	| 'image-clash';

export interface SkippedFile {
	path: string;
	reason: SkipReason;
}

export interface MarkdownFolderAdapter {
	readonly name: string;
	/** Why a file is left out, or null to import it. */
	skip(file: SourceFile): SkipReason | null;
}

/** Markdown and plain text, what bulk import writes. */
const NOTE_EXTENSIONS = new Set(['md', 'markdown', 'txt']);

/**
 * A note this big is almost certainly an export or a log, not something
 * written by hand, and it would crowd a batch. The bulk route itself only
 * caps the whole request.
 */
export const MAX_NOTE_BYTES = 5 * 1024 * 1024;

/**
 * Obsidian: dot-folders (`.obsidian/`, `.trash/`) and dotfiles are app state,
 * and anything that is not markdown is an attachment. The bulk route takes text
 * only; of the attachments, `planImport` keeps the images and reports the rest.
 */
export const obsidianAdapter: MarkdownFolderAdapter = {
	name: 'Obsidian',
	skip(file) {
		const segments = file.path.split('/');
		if (segments.some((s) => s.startsWith('.') && s !== '.' && s !== '..')) return 'hidden';
		if (!NOTE_EXTENSIONS.has(pathExtension(segments.at(-1) ?? '').toLowerCase()))
			return 'attachment';
		if (file.size === 0) return 'empty';
		if (file.size > MAX_NOTE_BYTES) return 'too-large';
		return null;
	}
};

/** At most this many files per request; the server allows 2000. */
export const BATCH_MAX_FILES = 400;

/**
 * At most this many bytes of note content per request. The server refuses a
 * body over 96 MB, and JSON string escaping can roughly double odd content, so
 * this leaves room.
 */
export const BATCH_MAX_BYTES = 40 * 1024 * 1024;

export interface PlannedFile {
	source: SourceFile;
	/** The path sent to the server, relative to the Space. */
	pathInSpace: string;
	/** Where the server will write it, by the ported rules. */
	savedPath: string;
}

export interface SpacePlan {
	/** The Space name sent to the server: the folder name, or the vault's. */
	name: string;
	slug: string;
	/** True for the vault-root notes' Space. */
	isRoot: boolean;
	/** Folder names that slugify to this Space, when more than one does. */
	mergedFrom: string[];
	files: PlannedFile[];
	bytes: number;
}

export interface PlannedImage {
	source: SourceFile;
	/** The file name it is stored under, which is the one notes look for. */
	name: string;
	/** The planned Space it goes to. */
	slug: string;
}

/** Files whose names slugify to the same vault path. Only `kept` is sent. */
export interface Collision {
	savedPath: string;
	kept: string;
	dropped: string[];
}

export interface ImportPlan {
	vaultName: string;
	adapter: string;
	spaces: SpacePlan[];
	skipped: SkippedFile[];
	collisions: Collision[];
	images: PlannedImage[];
	noteCount: number;
	bytes: number;
}

/**
 * Files from `<input webkitdirectory>`: `webkitRelativePath` starts with the
 * picked folder's name, which is the vault name and is not part of any note's
 * path.
 */
export function sourceFilesFromPicker(list: Iterable<File>): {
	vaultName: string;
	files: SourceFile[];
} {
	let vaultName = '';
	const files: SourceFile[] = [];
	for (const file of list) {
		const relative = file.webkitRelativePath || file.name;
		const slash = relative.indexOf('/');
		if (slash > 0) {
			vaultName ||= relative.slice(0, slash);
			files.push({
				path: relative.slice(slash + 1),
				size: file.size,
				read: () => file.text(),
				blob: file
			});
		} else {
			files.push({ path: relative, size: file.size, read: () => file.text(), blob: file });
		}
	}
	return { vaultName: vaultName || 'Vault', files };
}

/** The name an image is stored under, or why it is left out. */
function imageName(source: SourceFile): { name: string } | SkipReason {
	const name = searchName(source.path);
	if (!name || utf8Length(name) > MAX_SEGMENT_BYTES) return 'image-name';
	if (source.size === 0) return 'empty';
	if (source.size > MAX_IMAGE_BYTES) return 'image-too-large';
	return { name };
}

/**
 * Settles the Space of each image, given with the slug of its top-level folder.
 * A folder with no notes, such as `Attachments`, makes no Space of its own; its
 * images go to the vault's own Space, or else to the one with the most notes.
 * The user's ticks play no part, so an image has the same place in every run.
 *
 * Upload keeps an image's file name but not its folder, so two images with one
 * name in one Space would be one file. The first is kept, as with notes, and
 * the other is added to `skipped`.
 */
function placeImages(
	images: PlannedImage[],
	spaces: SpacePlan[],
	skipped: SkippedFile[]
): PlannedImage[] {
	const known = new Set(spaces.map((s) => s.slug));
	const shared =
		spaces.find((s) => s.isRoot) ??
		[...spaces].sort((a, b) => b.files.length - a.files.length).at(0);
	const taken = new Set<string>();
	const placed: PlannedImage[] = [];
	for (const image of images) {
		const slug = known.has(image.slug) ? image.slug : shared?.slug;
		if (!slug) continue; // No notes at all: there is nothing to import.
		const key = `${slug}/${image.name.toLowerCase()}`;
		if (taken.has(key)) {
			skipped.push({ path: image.source.path, reason: 'image-clash' });
			continue;
		}
		taken.add(key);
		placed.push({ ...image, slug });
	}
	return placed;
}

/**
 * Plans the import. Files are taken in path order, so which of two colliding
 * names is kept does not depend on the order the browser listed them.
 */
export function planImport(
	vaultName: string,
	files: SourceFile[],
	adapter: MarkdownFolderAdapter = obsidianAdapter
): ImportPlan {
	const skipped: SkippedFile[] = [];
	const bySlug = new Map<string, SpacePlan>();
	const keptBySaved = new Map<string, PlannedFile>();
	const collisions = new Map<string, Collision>();
	const images: PlannedImage[] = [];

	const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
	for (const source of sorted) {
		const segments = source.path.split('/').filter(Boolean);
		const isRoot = segments.length < 2;
		const name = isRoot ? vaultName : segments[0];
		const reason = adapter.skip(source);
		if (reason) {
			const image =
				reason === 'attachment' && isImagePath(source.path) ? imageName(source) : reason;
			if (typeof image === 'string') skipped.push({ path: source.path, reason: image });
			else images.push({ source, name: image.name, slug: spaceSlug(name) });
			continue;
		}
		const pathInSpace = isRoot ? segments.join('/') : segments.slice(1).join('/');
		const slug = spaceSlug(name);

		let space = bySlug.get(slug);
		if (!space) {
			space = { name, slug, isRoot, mergedFrom: [], files: [], bytes: 0 };
			bySlug.set(slug, space);
		} else if (space.name !== name && !space.mergedFrom.includes(name)) {
			if (space.mergedFrom.length === 0) space.mergedFrom.push(space.name);
			space.mergedFrom.push(name);
		}

		const savedPath = safePath(slug, pathInSpace);
		const earlier = keptBySaved.get(savedPath);
		if (earlier) {
			const clash = collisions.get(savedPath) ?? {
				savedPath,
				kept: earlier.source.path,
				dropped: []
			};
			clash.dropped.push(source.path);
			collisions.set(savedPath, clash);
			continue;
		}
		const planned = { source, pathInSpace, savedPath };
		keptBySaved.set(savedPath, planned);
		space.files.push(planned);
		space.bytes += source.size;
	}

	const spaces = [...bySlug.values()].sort(
		(a, b) => Number(a.isRoot) - Number(b.isRoot) || a.name.localeCompare(b.name)
	);
	return {
		vaultName,
		adapter: adapter.name,
		spaces,
		skipped,
		collisions: [...collisions.values()],
		images: placeImages(images, spaces, skipped),
		noteCount: spaces.reduce((n, s) => n + s.files.length, 0),
		bytes: spaces.reduce((n, s) => n + s.bytes, 0)
	};
}

/** A Space's files cut into requests the server will take. */
export function batches(
	files: PlannedFile[],
	maxFiles = BATCH_MAX_FILES,
	maxBytes = BATCH_MAX_BYTES
): PlannedFile[][] {
	const out: PlannedFile[][] = [];
	let current: PlannedFile[] = [];
	let bytes = 0;
	for (const file of files) {
		if (current.length > 0 && (current.length >= maxFiles || bytes + file.source.size > maxBytes)) {
			out.push(current);
			current = [];
			bytes = 0;
		}
		current.push(file);
		bytes += file.source.size;
	}
	if (current.length > 0) out.push(current);
	return out;
}
