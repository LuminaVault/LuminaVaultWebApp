import type { ApiClient } from '#lib/api/client.js';
import { saveBlob } from '#lib/vault/save-blob.js';

/** `luminavault-export-YYYY-MM-DD.zip` — dated, because people run this more than once. */
export function vaultExportFilename(now: Date = new Date()): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	const stamp = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
	return `luminavault-export-${stamp}.zip`;
}

/** Pulls the whole vault and hands it to the browser as a download. */
export async function downloadVaultExport(api: ApiClient, now: Date = new Date()): Promise<void> {
	saveBlob(await api.requestBlob('/v1/vault/export'), vaultExportFilename(now));
}
