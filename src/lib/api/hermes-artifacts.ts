import type { RequestOptions } from '$lib/api/client';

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
	opts: { kind?: HermesArtifactKind | 'all'; q?: string; before?: string; limit?: number } = {}
): Promise<HermesArtifactListResponse> {
	const params = new URLSearchParams();
	if (opts.kind && opts.kind !== 'all') params.set('kind', opts.kind);
	if (opts.q?.trim()) params.set('q', opts.q.trim());
	if (opts.before) params.set('before', opts.before);
	if (opts.limit) params.set('limit', String(opts.limit));
	const query = params.toString();
	return api.request<HermesArtifactListResponse>(`/v1/hermes/artifacts${query ? `?${query}` : ''}`);
}
