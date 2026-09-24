/**
 * Turns dropped or picked files into the wire shape the server flattens.
 *
 * Extraction is text-only and deliberately so. There is no chat blob-upload
 * endpoint, and inventing one here would produce a half-built feature: images
 * belong on the capture and ingestion path, which already handles them and
 * returns a vault file the user can attach by reference.
 */
import type { components } from '#lib/types/generated/api.js';

export type ChatAttachment = components['schemas']['ChatAttachmentDTO'];

/** Refused rather than silently truncated, so the user knows what was sent.
 *  The server caps again on its side; this one exists to avoid reading a
 *  200MB file into memory to find out it was too big. */
export const MAX_ATTACHMENT_BYTES = 512 * 1024;

/** What can be read as text with a plain file read. Anything else needs
 *  extraction the browser cannot do, and guessing produces mojibake rather
 *  than an error. */
export const TEXT_EXTENSIONS = [
	'txt',
	'md',
	'markdown',
	'json',
	'yaml',
	'yml',
	'csv',
	'tsv',
	'log',
	'html',
	'xml',
	'css',
	'js',
	'ts',
	'tsx',
	'jsx',
	'py',
	'rb',
	'go',
	'rs',
	'swift',
	'java',
	'kt',
	'c',
	'h',
	'cpp',
	'sh',
	'sql',
	'toml',
	'ini',
	'conf'
] as const;

export function isTextFile(file: File): boolean {
	if (file.type.startsWith('text/')) return true;
	if (file.type === 'application/json') return true;
	const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
	return (TEXT_EXTENSIONS as readonly string[]).includes(extension);
}

export type AttachmentRejection = { name: string; reason: string };

export interface AttachmentReadResult {
	attachments: ChatAttachment[];
	rejected: AttachmentRejection[];
}

/** Reads what it can and reports what it could not, rather than throwing on
 *  the first bad file. Dropping five files and losing all of them because one
 *  was a PDF would be worse than attaching four and saying so. */
export async function readAttachments(files: readonly File[]): Promise<AttachmentReadResult> {
	const attachments: ChatAttachment[] = [];
	const rejected: AttachmentRejection[] = [];

	for (const file of files) {
		if (!isTextFile(file)) {
			rejected.push({ name: file.name, reason: 'not a text file' });
			continue;
		}
		if (file.size > MAX_ATTACHMENT_BYTES) {
			rejected.push({ name: file.name, reason: 'too large' });
			continue;
		}
		try {
			const text = await file.text();
			if (text.trim().length === 0) {
				rejected.push({ name: file.name, reason: 'empty' });
				continue;
			}
			attachments.push({ kind: 'text', name: file.name, text });
		} catch {
			rejected.push({ name: file.name, reason: 'could not be read' });
		}
	}

	return { attachments, rejected };
}

/** A link the user pasted or dropped. */
export function linkAttachment(url: string): ChatAttachment {
	let name = url;
	try {
		name = new URL(url).hostname;
	} catch {
		/* keep the raw string; it is still the best label available */
	}
	return { kind: 'link', name, url };
}
