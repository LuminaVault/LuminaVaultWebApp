/**
 * State for the workspace panes: a file tree on one side, the review list and
 * a diff on the other.
 *
 * Reads only. The server exposes nothing that writes, so there is nothing here
 * that could stage, commit or push even by accident.
 *
 * Every load is abortable and every response is checked against the path it
 * was asked for. Without that a slow directory listing can land after the user
 * has already clicked into somewhere else, and the tree silently shows the
 * wrong folder — the kind of bug that reads as data loss.
 */
import {
	fetchDiff,
	fetchFile,
	fetchListing,
	fetchStatus,
	parentPath,
	sortEntries,
	type WorkspaceApi,
	type WorkspaceChange,
	type WorkspaceEntry,
	type WorkspaceStatus
} from './workspace';

/** What the server actually says when a tenant has no remote Hermes.
 *
 *  Worth naming, because it is a configuration state rather than a failure and
 *  deserves different copy. The code is `hermes_mirror_unsupported`, not
 *  anything workspace-specific: it comes from the shared mirror error mapper.
 *  An earlier version of this file guessed `hermes_workspace_unsupported`,
 *  which the server never emits, so every tenant without a checkout saw a red
 *  error instead of the explanation. Verified against staging. */
const UNSUPPORTED = 'hermes_mirror_unsupported';

export type WorkspaceSelection =
	| { kind: 'none' }
	| { kind: 'file'; path: string }
	| { kind: 'diff'; path: string };

export class WorkspaceViewModel {
	/** Absolute path of the repository being inspected. */
	root = $state('');
	/** Directory currently shown in the tree. */
	cwd = $state('');
	entries = $state<WorkspaceEntry[]>([]);
	status = $state<WorkspaceStatus | null>(null);

	selection = $state<WorkspaceSelection>({ kind: 'none' });
	fileContent = $state<string | null>(null);
	diffText = $state<string | null>(null);
	diffTruncated = $state(false);

	loadingTree = $state(false);
	loadingDetail = $state(false);
	error = $state<string | null>(null);
	/** True when this tenant has no remote Hermes to inspect. A different
	 *  state from an error: nothing is broken, there is simply no checkout. */
	unsupported = $state(false);

	private treeAbort?: AbortController;
	private detailAbort?: AbortController;

	constructor(private readonly api: WorkspaceApi) {}

	get canGoUp(): boolean {
		return this.cwd !== this.root && parentPath(this.cwd) !== null;
	}

	get changes(): WorkspaceChange[] {
		return this.status?.changes ?? [];
	}

	/** Point the panes at a repository and load both sides. */
	async open(root: string): Promise<void> {
		this.root = root;
		this.selection = { kind: 'none' };
		this.fileContent = null;
		this.diffText = null;
		this.unsupported = false;
		this.error = null;
		await Promise.all([this.loadStatus(), this.listDirectory(root)]);
	}

	async listDirectory(path: string): Promise<void> {
		this.treeAbort?.abort();
		const controller = new AbortController();
		this.treeAbort = controller;
		this.loadingTree = true;
		try {
			const listing = await fetchListing(this.api, path, controller.signal);
			// A listing that arrives after the user has moved on must not
			// replace what they are looking at now.
			if (controller.signal.aborted) return;
			this.cwd = path;
			this.entries = sortEntries(listing.entries);
		} catch (error) {
			if (!controller.signal.aborted) this.applyError(error);
		} finally {
			if (!controller.signal.aborted) this.loadingTree = false;
		}
	}

	async goUp(): Promise<void> {
		const parent = parentPath(this.cwd);
		if (parent) await this.listDirectory(parent);
	}

	async openEntry(entry: WorkspaceEntry): Promise<void> {
		if (entry.isDirectory) {
			await this.listDirectory(entry.path);
			return;
		}
		await this.showFile(entry.path);
	}

	async showFile(path: string): Promise<void> {
		this.selection = { kind: 'file', path };
		await this.loadDetail(async (signal) => {
			const file = await fetchFile(this.api, path, signal);
			this.fileContent = file.content;
			this.diffText = null;
		});
	}

	async showDiff(file: string): Promise<void> {
		this.selection = { kind: 'diff', path: file };
		await this.loadDetail(async (signal) => {
			const diff = await fetchDiff(this.api, this.root, file, signal);
			this.diffText = diff.diff;
			this.diffTruncated = diff.truncated;
			this.fileContent = null;
		});
	}

	/** Re-reads the repository state. Cheap enough to call after the user
	 *  expects something to have changed. */
	async loadStatus(): Promise<void> {
		try {
			this.status = await fetchStatus(this.api, this.root);
		} catch (error) {
			this.applyError(error);
		}
	}

	private async loadDetail(body: (signal: AbortSignal) => Promise<void>): Promise<void> {
		this.detailAbort?.abort();
		const controller = new AbortController();
		this.detailAbort = controller;
		this.loadingDetail = true;
		try {
			await body(controller.signal);
		} catch (error) {
			if (!controller.signal.aborted) this.applyError(error);
		} finally {
			if (!controller.signal.aborted) this.loadingDetail = false;
		}
	}

	private applyError(error: unknown): void {
		const message = error instanceof Error ? error.message : String(error);
		if (message.includes(UNSUPPORTED)) {
			// Not a failure: this tenant simply has no checkout to look at.
			this.unsupported = true;
			this.error = null;
			return;
		}
		this.error = error instanceof Error ? error.message : 'Could not read the workspace.';
	}
}
