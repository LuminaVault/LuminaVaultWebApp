/**
 * How a vault file is shown. The server stores a fixed list of extensions
 * (`allowedExtensions` in its `internal/vaultfiles/paths.go`), so the name
 * settles it.
 */
import { isImagePath } from '#lib/vault/image-paths.js';

export type FileKind = 'text' | 'image' | 'pdf' | 'audio' | 'video';

const MEDIA_TYPES: Record<string, string> = {
	pdf: 'application/pdf',
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4',
	aac: 'audio/aac',
	wav: 'audio/wav',
	flac: 'audio/flac',
	mp4: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm'
};

/** The media type for a PDF, audio or video file's name; undefined for the rest. */
export function mediaType(path: string): string | undefined {
	return MEDIA_TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()];
}

export function fileKind(path: string): FileKind {
	if (isImagePath(path)) return 'image';
	const type = mediaType(path);
	if (type === 'application/pdf') return 'pdf';
	if (type?.startsWith('audio/')) return 'audio';
	if (type?.startsWith('video/')) return 'video';
	return 'text';
}
