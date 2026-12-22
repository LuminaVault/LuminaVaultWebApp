import type { ApiClient, RequestOptions } from '#lib/api/client.js';

export type VaultApi = Pick<ApiClient, 'request' | 'requestText'>;

/**
 * `api`, for one vault. The client names whichever vault is active when a
 * request is sent; an editor's last save, its rescue copy and an image still
 * uploading run after the user has switched, and would land in the vault they
 * switched to: a private note's text in a team's vault.
 */
export function pinnedToVault(api: VaultApi, vaultId: string | null): VaultApi {
	if (!vaultId) return api;
	const pin = (options: RequestOptions = {}): RequestOptions => ({
		...options,
		headers: { ...options.headers, 'X-Vault-ID': vaultId }
	});
	return {
		request: (path, options) => api.request(path, pin(options)),
		requestText: (path, options) => api.requestText(path, pin(options))
	};
}
