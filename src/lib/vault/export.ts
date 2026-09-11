import type { ApiClient } from '$lib/api/client';

/** `luminavault-export-YYYY-MM-DD.zip` — dated, because people run this more than once. */
export function vaultExportFilename(now: Date = new Date()): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	const stamp = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
	return `luminavault-export-${stamp}.zip`;
}

/**
 * Pulls the whole vault and hands it to the browser as a download.
 *
 * The archive can be large, so the object URL is revoked as soon as the click
 * has been dispatched — holding it keeps the entire blob resident. The revoke
 * lives in `finally` so a failure partway through the click still releases it.
 */
export async function downloadVaultExport(api: ApiClient, now: Date = new Date()): Promise<void> {
	const blob = await api.requestBlob('/v1/vault/export');
	const url = URL.createObjectURL(blob);
	try {
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = vaultExportFilename(now);
		anchor.rel = 'noopener';
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
	} finally {
		URL.revokeObjectURL(url);
	}
}
