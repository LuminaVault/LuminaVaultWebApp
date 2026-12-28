/**
 * The vault file at a path, listed or not.
 *
 * The page lists the newest 100 files, but a citation, a backlink or a table row
 * can name any of them. So the rows on screen are looked at first, and then the
 * server is asked.
 */

import type { ApiClient } from '#lib/api/client.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { VaultFile, VaultListResponse } from '#lib/parity/types.js';
import { findByPath } from './names.js';

/**
 * Undefined when there is no such file; throws when the server could not be asked,
 * which is not the same thing.
 */
export async function findVaultFile(
	api: Pick<ApiClient, 'request'>,
	listed: readonly VaultFile[],
	path: string,
	{ space }: { space?: string } = {}
): Promise<VaultFile | undefined> {
	const known = findByPath(listed, path);
	if (known) return known;
	// `q` matches part of a path, so other files can fill the first page.
	let before: string | undefined;
	do {
		const found = await api.request<VaultListResponse>(
			parityEndpoints.vault.files({ q: path, space, limit: 100, before }),
			{ responseKeys: 'asIs' }
		);
		const target = findByPath(found.files, path);
		if (target) return target;
		before = found.files.length > 0 ? (found.nextBefore ?? undefined) : undefined;
	} while (before);
	return undefined;
}
