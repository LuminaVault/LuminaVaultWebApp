/**
 * An image pasted, dropped or picked in the note editor, into the vault.
 *
 * Upload keeps only the file name and puts it in the note's Space (or the
 * inbox), and a second file with the same name replaces the first. Every
 * screenshot on a Mac is called `image.png`, so the name is made here.
 */
import type { ApiClient } from '#lib/api/client.js';
import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { VaultUploadResponse } from '#lib/parity/types.js';

type Api = Pick<ApiClient, 'request'>;

/** The server's cap on one file (`defaultMaxFileSize`). */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** The image types the server stores, by the extension each is saved under. */
export const IMAGE_TYPES: Readonly<Record<string, string>> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif',
	heic: 'image/heic',
	heif: 'image/heif'
};

/** The extension to save `file` under, or null when the vault takes no such image. */
export function imageExtension(file: Pick<File, 'name' | 'type'>): string | null {
	const byType = Object.keys(IMAGE_TYPES).find(
		(ext) => IMAGE_TYPES[ext] === file.type.toLowerCase()
	);
	if (byType) return byType;
	// Chrome gives a HEIC file no type at all.
	if (file.type !== '') return null;
	const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
	if (ext === 'jpeg') return 'jpg';
	return ext in IMAGE_TYPES ? ext : null;
}

/** `image-20261222-174501-3fa9c1.png`, in the user's own time. */
export function imageName(ext: string, now: Date, unique: string): string {
	const two = (n: number) => String(n).padStart(2, '0');
	const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
	const time = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
	return `image-${day}-${time}-${unique}.${ext}`;
}

/** Stores `file` and answers with its vault path. Throws an Error fit to show. */
export async function uploadNoteImage(
	api: Api,
	file: File,
	spaceId: string | null | undefined,
	now = new Date()
): Promise<string> {
	const label = file.name || 'This image';
	const ext = imageExtension(file);
	if (!ext) throw new Error(`${label} is not a PNG, JPEG, WebP, GIF or HEIC image.`);
	if (file.size > MAX_IMAGE_BYTES) throw new Error(`${label} is over 10 MB.`);
	const name = imageName(ext, now, crypto.randomUUID().slice(0, 6));
	try {
		const saved = await api.request<VaultUploadResponse>(
			// Processed: there is no text in it for Sync & Learn to read.
			parityEndpoints.vault.upload(`inbox/${name}`, spaceId || undefined, {
				processed: true
			}),
			{
				method: 'POST',
				rawBody: file,
				headers: {
					'Content-Type': IMAGE_TYPES[ext],
					// Never over a file that is there already.
					'If-None-Match': '*'
				},
				idempotencyKey: crypto.randomUUID()
			}
		);
		return saved.path;
	} catch (cause) {
		if (!isAPIError(cause)) throw cause;
		throw new Error(`Could not add ${label}. ${apiErrorMessage(cause)}`, { cause });
	}
}

/**
 * How a note shows the image at `path`. The whole path, so opening the note
 * needs no search; if the file moves, its name still finds it.
 */
export function imageEmbed(path: string): string {
	return `![[${path}]]`;
}
