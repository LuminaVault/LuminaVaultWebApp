import { describe, expect, it } from 'vitest';
import { WorkspaceViewModel } from './workspace-view-model.svelte';
import type { WorkspaceApi } from './workspace';

type Handler = (path: string) => unknown;

function api(handler: Handler): WorkspaceApi & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		async request<T>(path: string, options?: { signal?: AbortSignal }): Promise<T> {
			calls.push(path);
			const value = handler(path);
			if (value instanceof Promise) return (await value) as T;
			if (options?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
			return value as T;
		}
	};
}

const emptyStatus = {
	repo: { root: '/repo', branch: 'main', isDetached: false },
	branches: [],
	worktrees: [],
	changes: []
};

function listing(path: string, names: Array<[string, boolean]>) {
	return {
		path,
		entries: names.map(([name, isDirectory]) => ({
			name,
			path: `${path}/${name}`,
			isDirectory
		}))
	};
}

function route(path: string) {
	if (path.includes('/status')) return emptyStatus;
	if (path.includes('/files')) {
		return listing('/repo', [
			['Sources', true],
			['README.md', false]
		]);
	}
	if (path.includes('/file')) return { path: '/repo/README.md', content: '# hi', truncated: false };
	if (path.includes('/diff')) return { path: 'README.md', diff: '@@ -1 +1 @@', truncated: false };
	return {};
}

describe('WorkspaceViewModel', () => {
	it('loads the tree and the status when opened', async () => {
		const vm = new WorkspaceViewModel(api(route));
		await vm.open('/repo');

		expect(vm.cwd).toBe('/repo');
		expect(vm.entries.map((e) => e.name)).toEqual(['Sources', 'README.md']);
		expect(vm.status?.repo.branch).toBe('main');
		expect(vm.error).toBeNull();
	});

	it('opens a directory into the tree and a file into the detail pane', async () => {
		const vm = new WorkspaceViewModel(api(route));
		await vm.open('/repo');

		await vm.openEntry({ name: 'Sources', path: '/repo/Sources', isDirectory: true });
		expect(vm.cwd).toBe('/repo/Sources');

		await vm.openEntry({ name: 'README.md', path: '/repo/README.md', isDirectory: false });
		expect(vm.selection).toEqual({ kind: 'file', path: '/repo/README.md' });
		expect(vm.fileContent).toBe('# hi');
	});

	it('showing a diff clears the file view, and vice versa', async () => {
		// Both cannot be on screen at once; leaving the other set would render
		// a file's contents under a diff header.
		const vm = new WorkspaceViewModel(api(route));
		await vm.open('/repo');

		await vm.showFile('/repo/README.md');
		expect(vm.diffText).toBeNull();

		await vm.showDiff('README.md');
		expect(vm.fileContent).toBeNull();
		expect(vm.diffText).toBe('@@ -1 +1 @@');
	});

	it('can walk up but not past the repository root', async () => {
		const vm = new WorkspaceViewModel(api(route));
		await vm.open('/repo');
		expect(vm.canGoUp).toBe(false);

		await vm.listDirectory('/repo/Sources');
		expect(vm.canGoUp).toBe(true);
	});

	/// A tenant with no remote Hermes is a configuration state, not a fault.
	/// Showing it as an error would send someone hunting for a broken thing.
	///
	/// The string matters: the server emits `hermes_mirror_unsupported` from
	/// the shared mirror error mapper, not a workspace-specific code. This test
	/// previously asserted a code nobody sends, so it passed while the real
	/// path was broken.
	it('treats an unsupported workspace as a state, not an error', async () => {
		const vm = new WorkspaceViewModel(
			api(() => {
				throw new Error('hermes_mirror_unsupported');
			})
		);
		await vm.open('/repo');

		expect(vm.unsupported).toBe(true);
		expect(vm.error).toBeNull();
	});

	it('surfaces a real failure as an error', async () => {
		const vm = new WorkspaceViewModel(
			api(() => {
				throw new Error('gateway exploded');
			})
		);
		await vm.open('/repo');

		expect(vm.unsupported).toBe(false);
		expect(vm.error).toBe('gateway exploded');
	});

	/// Without this, a slow listing lands after the user has clicked into
	/// somewhere else and the tree silently shows the wrong folder.
	it('a superseded listing does not overwrite the current directory', async () => {
		// Typed through a holder so the compiler cannot narrow it to `never`:
		// the assignment happens inside a closure it does not follow.
		const gate: { resolve: ((value: unknown) => void) | null } = { resolve: null };
		const client: WorkspaceApi = {
			async request<T>(path: string, options?: { signal?: AbortSignal }): Promise<T> {
				if (path.includes('/status')) return emptyStatus as T;
				if (path.includes('slow')) {
					await new Promise((resolve) => {
						gate.resolve = resolve;
					});
					if (options?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
					return listing('/repo/slow', []) as T;
				}
				return listing('/repo/fast', [['a', false]]) as T;
			}
		};

		const vm = new WorkspaceViewModel(client);
		vm.root = '/repo';
		const slow = vm.listDirectory('/repo/slow');
		await vm.listDirectory('/repo/fast');
		gate.resolve?.(null);
		await slow;

		expect(vm.cwd).toBe('/repo/fast');
	});

	it('exposes the change list from the status', async () => {
		const withChanges = {
			...emptyStatus,
			changes: [{ path: 'a.swift', added: 3, removed: 1, status: 'modified' }]
		};
		const vm = new WorkspaceViewModel(
			api((path) => (path.includes('/status') ? withChanges : route(path)))
		);
		await vm.open('/repo');

		expect(vm.changes).toHaveLength(1);
		expect(vm.changes[0].path).toBe('a.swift');
	});

	it('flags a truncated diff so the pane can say so', async () => {
		const vm = new WorkspaceViewModel(
			api((path) =>
				path.includes('/diff') ? { path: 'big.swift', diff: 'cut', truncated: true } : route(path)
			)
		);
		await vm.open('/repo');
		await vm.showDiff('big.swift');

		expect(vm.diffTruncated).toBe(true);
	});
});
