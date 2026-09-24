/**
 * The agent's checkout, read-only.
 *
 * Every call proxies the tenant's Hermes through our server, so what this
 * shows is what the agent is actually working from rather than a second
 * opinion computed here.
 *
 * There is no write surface on purpose. The upstream API can stage, commit,
 * push and open pull requests; none of it is reachable, and adding it needs an
 * auth scope, an audit trail and a confirmation step rather than four more
 * functions here.
 */
import type { components } from '#lib/types/generated/api.js';

export type WorkspaceStatus = components['schemas']['HermesWorkspaceStatusDTO'];
export type WorkspaceListing = components['schemas']['HermesWorkspaceListingDTO'];
export type WorkspaceFile = components['schemas']['HermesWorkspaceFileDTO'];
export type WorkspaceDiff = components['schemas']['HermesWorkspaceDiffDTO'];
export type WorkspaceChange = components['schemas']['HermesWorkspaceChangeDTO'];
export type WorkspaceEntry = components['schemas']['HermesWorkspaceFileEntryDTO'];

/** Just the call shape, so a test can drive this without a session. */
export interface WorkspaceApi {
	request<T>(path: string, options?: { signal?: AbortSignal }): Promise<T>;
}

function query(params: Record<string, string>): string {
	return new URLSearchParams(params).toString();
}

export function fetchStatus(
	api: WorkspaceApi,
	path: string,
	signal?: AbortSignal
): Promise<WorkspaceStatus> {
	return api.request<WorkspaceStatus>(`/v1/hermes/workspace/status?${query({ path })}`, { signal });
}

export function fetchListing(
	api: WorkspaceApi,
	path: string,
	signal?: AbortSignal
): Promise<WorkspaceListing> {
	return api.request<WorkspaceListing>(`/v1/hermes/workspace/files?${query({ path })}`, { signal });
}

export function fetchFile(
	api: WorkspaceApi,
	path: string,
	signal?: AbortSignal
): Promise<WorkspaceFile> {
	return api.request<WorkspaceFile>(`/v1/hermes/workspace/file?${query({ path })}`, { signal });
}

export function fetchDiff(
	api: WorkspaceApi,
	repoPath: string,
	file: string,
	signal?: AbortSignal
): Promise<WorkspaceDiff> {
	return api.request<WorkspaceDiff>(
		`/v1/hermes/workspace/diff?${query({ path: repoPath, file })}`,
		{
			signal
		}
	);
}

/** Total lines added and removed across a change set, for a summary line. */
export function churn(changes: readonly WorkspaceChange[]): { added: number; removed: number } {
	return changes.reduce(
		(total, change) => ({
			added: total.added + change.added,
			removed: total.removed + change.removed
		}),
		{ added: 0, removed: 0 }
	);
}

/** Directories first, then files, each alphabetical — the order every file
 *  tree uses, and the one a reader scans fastest. */
export function sortEntries(entries: readonly WorkspaceEntry[]): WorkspaceEntry[] {
	return [...entries].sort((a, b) => {
		if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
		return a.name.localeCompare(b.name);
	});
}

/** The parent of an absolute path, or null at the root. Lets "go up" work
 *  without asking the server where it is. */
export function parentPath(path: string): string | null {
	const trimmed = path.replace(/\/+$/, '');
	if (!trimmed || trimmed === '/') return null;
	const cut = trimmed.lastIndexOf('/');
	if (cut <= 0) return '/';
	return trimmed.slice(0, cut);
}
