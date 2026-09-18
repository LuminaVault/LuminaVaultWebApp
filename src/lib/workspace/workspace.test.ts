import { describe, expect, it, vi } from 'vitest';
import {
	churn,
	fetchDiff,
	fetchListing,
	fetchStatus,
	parentPath,
	sortEntries,
	type WorkspaceApi,
	type WorkspaceChange,
	type WorkspaceEntry
} from './workspace';

function api(): WorkspaceApi & { paths: string[] } {
	const paths: string[] = [];
	return {
		paths,
		async request<T>(path: string): Promise<T> {
			paths.push(path);
			return {} as T;
		}
	};
}

function entry(name: string, isDirectory: boolean): WorkspaceEntry {
	return { name, path: `/repo/${name}`, isDirectory };
}

function change(path: string, added: number, removed: number): WorkspaceChange {
	return { path, added, removed, status: 'modified' };
}

describe('request shapes', () => {
	it('encodes the repository path', async () => {
		const client = api();
		await fetchStatus(client, '/work/my repo');
		expect(client.paths[0]).toBe('/v1/hermes/workspace/status?path=%2Fwork%2Fmy+repo');
	});

	it('sends both path and file for a diff', async () => {
		const client = api();
		await fetchDiff(client, '/work/repo', 'Sources/App/main.swift');
		expect(client.paths[0]).toContain('path=%2Fwork%2Frepo');
		expect(client.paths[0]).toContain('file=Sources%2FApp%2Fmain.swift');
	});

	it('passes the abort signal through', async () => {
		const request = vi.fn().mockResolvedValue({});
		const controller = new AbortController();
		await fetchListing({ request }, '/work/repo', controller.signal);
		expect(request).toHaveBeenCalledWith(expect.any(String), { signal: controller.signal });
	});
});

describe('sortEntries', () => {
	// The order every file tree uses, and the one a reader scans fastest.
	it('puts directories first, then sorts alphabetically within each group', () => {
		const sorted = sortEntries([
			entry('README.md', false),
			entry('Tests', true),
			entry('Package.swift', false),
			entry('Sources', true)
		]);
		expect(sorted.map((e) => e.name)).toEqual(['Sources', 'Tests', 'Package.swift', 'README.md']);
	});

	it('does not mutate its input', () => {
		const input = [entry('b', false), entry('a', true)];
		sortEntries(input);
		expect(input.map((e) => e.name)).toEqual(['b', 'a']);
	});
});

describe('churn', () => {
	it('totals added and removed across a change set', () => {
		expect(churn([change('a', 10, 2), change('b', 3, 7)])).toEqual({ added: 13, removed: 9 });
	});

	it('is zero for an empty change set', () => {
		expect(churn([])).toEqual({ added: 0, removed: 0 });
	});
});

describe('parentPath', () => {
	it('walks up one level', () => {
		expect(parentPath('/work/repo/Sources')).toBe('/work/repo');
		expect(parentPath('/work/repo')).toBe('/work');
	});

	// Without this the "go up" control would offer an infinite climb.
	it('stops at the root', () => {
		expect(parentPath('/work')).toBe('/');
		expect(parentPath('/')).toBeNull();
		expect(parentPath('')).toBeNull();
	});

	it('ignores a trailing slash', () => {
		expect(parentPath('/work/repo/')).toBe('/work');
	});
});
