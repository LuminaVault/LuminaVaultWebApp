/**
 * State for the Obsidian vault import page: pick a folder, review the dry run,
 * run it, read the report. Logic lives in `plan.ts` and `run.ts`; this holds
 * the steps and talks to the session.
 */

import { parityEndpoints } from '#lib/parity/endpoints.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';
import { SvelteSet } from 'svelte/reactivity';
import {
	planImport,
	sourceFilesFromPicker,
	type ImportPlan,
	type SkipReason,
	type SpacePlan
} from './plan';
import {
	NEEDS_ATTENTION,
	runImport,
	type BulkRequest,
	type BulkResponse,
	type FileOutcome,
	type FileStatus,
	type ImportProgress,
	type ImportReport,
	type OnConflict
} from './run';

type SpaceDTO = components['schemas']['SpaceDTO'];

export type Step = 'pick' | 'review' | 'running' | 'done';

export const SKIP_REASON_LABELS: Record<SkipReason, string> = {
	hidden: 'Obsidian settings and hidden files',
	attachment: 'Attachments (images, PDFs, canvases)',
	empty: 'Empty files',
	'too-large': 'Files over 5 MB'
};

export const STATUS_LABELS: Record<FileStatus, string> = {
	imported: 'Imported',
	updated: 'Replaced',
	unchanged: 'Already there',
	empty: 'Empty',
	hidden: 'Hidden',
	unsupported: 'Not markdown',
	collision: 'Name clash',
	exists: 'Kept your note',
	failed: 'Failed'
};

export class VaultImportViewModel {
	step = $state<Step>('pick');
	plan = $state<ImportPlan | null>(null);
	/** Space slugs the user unticked in the review. */
	excluded = new SvelteSet<string>();
	onConflict = $state<OnConflict>('skip');
	progress = $state<ImportProgress | null>(null);
	report = $state<ImportReport | null>(null);
	error = $state<string | null>(null);
	existingSpaces = $state<SpaceDTO[]>([]);
	private controller: AbortController | null = null;

	readonly post: (body: BulkRequest) => Promise<BulkResponse>;

	constructor(post?: (body: BulkRequest) => Promise<BulkResponse>) {
		this.post =
			post ??
			((body) =>
				session.api.request<BulkResponse>(parityEndpoints.imports.vaultBulk(), {
					method: 'POST',
					body
				}));
	}

	async loadSpaces(): Promise<void> {
		try {
			this.existingSpaces = (
				await session.api.request<{ spaces: SpaceDTO[] }>('/v1/spaces')
			).spaces;
		} catch {
			// Only the "adds to an existing Space" hint depends on this.
			this.existingSpaces = [];
		}
	}

	/** The existing Space a planned one would add to, matched by slug as the server does. */
	existingFor(space: SpacePlan): SpaceDTO | undefined {
		return this.existingSpaces.find((s) => s.slug === space.slug);
	}

	get selectedSpaces(): SpacePlan[] {
		return this.plan?.spaces.filter((s) => !this.excluded.has(s.slug)) ?? [];
	}

	get selectedNoteCount(): number {
		return this.selectedSpaces.reduce((n, s) => n + s.files.length, 0);
	}

	/** Skipped files grouped by reason, for the review. */
	get skippedByReason(): [SkipReason, string[]][] {
		const groups: Partial<Record<SkipReason, string[]>> = {};
		for (const s of this.plan?.skipped ?? []) (groups[s.reason] ??= []).push(s.path);
		return Object.entries(groups) as [SkipReason, string[]][];
	}

	pick(list: FileList | File[] | null): void {
		this.error = null;
		const files = list ? Array.from(list) : [];
		if (files.length === 0) return;
		const { vaultName, files: sources } = sourceFilesFromPicker(files);
		const plan = planImport(vaultName, sources);
		if (plan.noteCount === 0) {
			this.error = `No markdown notes found in “${vaultName}”. Pick the vault's top folder.`;
			return;
		}
		this.plan = plan;
		this.excluded.clear();
		this.report = null;
		this.step = 'review';
	}

	toggle(slug: string): void {
		if (this.excluded.has(slug)) this.excluded.delete(slug);
		else this.excluded.add(slug);
	}

	async start(): Promise<void> {
		if (!this.plan || this.selectedNoteCount === 0) return;
		const plan: ImportPlan = {
			...this.plan,
			spaces: this.selectedSpaces,
			noteCount: this.selectedNoteCount
		};
		this.controller = new AbortController();
		this.step = 'running';
		this.error = null;
		this.progress = { done: 0, total: plan.noteCount, space: '' };
		try {
			this.report = await runImport(plan, {
				onConflict: this.onConflict,
				post: this.post,
				signal: this.controller.signal,
				onProgress: (p) => (this.progress = p)
			});
		} catch (cause) {
			// runImport reports request failures itself; this is anything else
			// (a file the browser can no longer read), shown the same way.
			this.report = {
				spaces: [],
				files: [],
				stopped: {
					reason: 'error',
					message: cause instanceof Error ? cause.message : 'The import stopped.'
				}
			};
		} finally {
			this.controller = null;
			this.step = 'done';
		}
	}

	cancel(): void {
		this.controller?.abort();
	}

	/** Back to the review of the same folder: running again only sends what changed. */
	again(): void {
		this.report = null;
		this.progress = null;
		this.step = this.plan ? 'review' : 'pick';
	}

	reset(): void {
		this.plan = null;
		this.report = null;
		this.progress = null;
		this.error = null;
		this.excluded.clear();
		this.step = 'pick';
	}

	/** Totals across Spaces, by status. */
	get totals(): Partial<Record<FileStatus, number>> {
		const out: Partial<Record<FileStatus, number>> = {};
		for (const space of this.report?.spaces ?? []) {
			for (const [status, n] of Object.entries(space.counts) as [FileStatus, number][]) {
				out[status] = (out[status] ?? 0) + n;
			}
		}
		return out;
	}

	/** Files the user should look at: kept notes, name clashes, failures. */
	get needsAttention(): FileOutcome[] {
		return this.report?.files.filter((f) => NEEDS_ATTENTION.includes(f.status)) ?? [];
	}
}
