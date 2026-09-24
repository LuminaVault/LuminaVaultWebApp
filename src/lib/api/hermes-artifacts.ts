import type { RequestOptions } from '#lib/api/client.js';

export type HermesArtifactKind = 'image' | 'file' | 'link';

export interface HermesArtifact {
	id: string;
	kind: HermesArtifactKind;
	value: string;
	href: string;
	label: string;
	sessionID: string;
	sessionTitle: string;
	occurredAt: string;
}

export interface HermesArtifactListResponse {
	artifacts: HermesArtifact[];
	nextCursor?: string | null;
}

export interface HermesArtifactsApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export function listHermesArtifacts(
	api: HermesArtifactsApi,
	opts: {
		kind?: HermesArtifactKind | 'all';
		q?: string;
		before?: string;
		limit?: number;
		/** Scope to one Hermes session, so a chat surface shows only what the
		 *  run behind this conversation produced. Artifacts are keyed by
		 *  session rather than conversation; read the session id from the
		 *  run. */
		sessionID?: string;
	} = {}
): Promise<HermesArtifactListResponse> {
	const params = new URLSearchParams();
	if (opts.kind && opts.kind !== 'all') params.set('kind', opts.kind);
	if (opts.sessionID) params.set('sessionID', opts.sessionID);
	if (opts.q?.trim()) params.set('q', opts.q.trim());
	if (opts.before) params.set('before', opts.before);
	if (opts.limit) params.set('limit', String(opts.limit));
	const query = params.toString();
	return api.request<HermesArtifactListResponse>(`/v1/hermes/artifacts${query ? `?${query}` : ''}`);
}
