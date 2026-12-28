import { describe, expect, it } from 'vitest';
import { fileKind, mediaType } from './file-kind';

describe('fileKind', () => {
	it('sorts every type the vault stores', () => {
		const kinds: Record<string, string[]> = {
			image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'],
			pdf: ['pdf'],
			audio: ['mp3', 'm4a', 'aac', 'wav', 'flac'],
			video: ['mp4', 'mov', 'webm'],
			text: ['md', 'markdown', 'txt']
		};
		for (const [kind, extensions] of Object.entries(kinds)) {
			for (const extension of extensions) {
				expect(fileKind(`inbox/a.${extension}`), extension).toBe(kind);
			}
		}
	});

	it('ignores capitals, and dots elsewhere in the path', () => {
		expect(fileKind('inbox/Report.PDF')).toBe('pdf');
		expect(fileKind('talks.mp3/notes.md')).toBe('text');
		expect(fileKind('inbox/song.mp3.md')).toBe('text');
	});

	it('names the media type from the file name, for the viewer', () => {
		expect(mediaType('a.pdf')).toBe('application/pdf');
		expect(mediaType('a.M4A')).toBe('audio/mp4');
		expect(mediaType('a.wav')).toBe('audio/wav');
	});
});
