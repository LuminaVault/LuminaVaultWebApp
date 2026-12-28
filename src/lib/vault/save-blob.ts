/**
 * Hands `blob` to the browser as a download.
 *
 * The object URL is revoked as soon as the click has been dispatched: holding
 * it keeps the whole blob in memory. Both it and the anchor go in `finally`, so
 * a click that fails still releases them.
 */
export function saveBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	try {
		anchor.href = url;
		anchor.download = filename;
		anchor.rel = 'noopener';
		document.body.appendChild(anchor);
		anchor.click();
	} finally {
		anchor.remove();
		URL.revokeObjectURL(url);
	}
}
