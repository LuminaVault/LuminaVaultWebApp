/**
 * State for the Obsidian vault import page: pick a folder, review the dry run,
 * run it, read the report. Logic lives in `plan.ts` and `run.ts`; this holds
 * the steps and talks to the session.
 */

import { isAPIError } from '#lib/api/errors.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import { imageExtension, IMAGE_TYPES } from '#lib/vault/image-upload.js';
import { pinnedToVault } from '#lib/vault/pinned-api.js';
import type { VaultListResponse } from '#lib/parity/types.js';
import { session } from '#lib/stores/session.svelte.js';
import { teamsStore } from '#lib/teams/teams.svelte.js';
import type { components } from '#lib/types/generated/api.js';
import { SvelteSet } from 'svelte/reactivity';
import {
	planImport,
	sourceFilesFromPicker,
	type ImportPlan,
	type PlannedImage,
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
	attachment: 'Attachments (PDFs, canvases, audio)',
	empty: 'Empty files',
	'too-large': 'Notes over 5 MB',
	'image-too-large': 'Images over 10 MB',
	'image-name': 'Images whose name cannot be stored',
	'image-clash': 'Images with the same name as another one in their Space'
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

	/** The vault that was open when the page was: a switch must not split the import. */
	private readonly api = pinnedToVault(session.api, session.activeVaultId);
	readonly post: (body: BulkRequest) => Promise<BulkResponse>;

	constructor(post?: (body: BulkRequest) => Promise<BulkResponse>) {
		this.post =
			post ??
			((body) =>
				this.api.request<BulkResponse>(parityEndpoints.imports.vaultBulk(), {
					method: 'POST',
					body
				}));
	}

	private readonly putImage = async (
		image: PlannedImage,
		spaceID: string,
		replace: boolean
	): Promise<'added' | 'existing'> => {
		const ext = imageExtension({ name: image.name, type: '' });
		if (!ext || !image.source.blob) throw new Error(`Could not read ${image.source.path}.`);
		const headers: Record<string, string> = { 'Content-Type': IMAGE_TYPES[ext] };
		if (!replace) headers['If-None-Match'] = '*';
		try {
			await this.api.request(
				parityEndpoints.vault.upload(`inbox/${image.name}`, spaceID, { processed: true }),
				{
					method: 'POST',
					rawBody: image.source.blob,
					headers,
					idempotencyKey: crypto.randomUUID()
				}
			);
			return 'added';
		} catch (cause) {
			const taken = isAPIError(cause) && cause.kind === 'httpError' && cause.statusCode === 412;
			if (taken && !replace) return 'existing';
			throw cause;
		}
	};

	/**
	 * Names of the images already in a Space. Best effort: one that is missed is
	 * sent, and the server keeps the file it has.
	 */
	private readonly storedImages = async (
		slug: string,
		images: PlannedImage[]
	): Promise<ReadonlySet<string>> => {
		const names = new SvelteSet<string>();
		const extensions = new SvelteSet(
			images.map(({ name }) => name.slice(name.lastIndexOf('.')).toLowerCase())
		);
		try {
			for (const q of extensions) {
				let before: string | undefined;
				do {
					const page: VaultListResponse = await this.api.request<VaultListResponse>(
						parityEndpoints.vault.files({ space: slug, q, limit: 200, before })
					);
					for (const { path } of page.files) names.add(path.split('/').pop() ?? '');
					before = page.nextBefore ?? undefined;
				} while (before && !this.controller?.signal.aborted);
			}
		} catch {
			// Whatever was found still saves an upload.
		}
		return names;
	};

	/**
	 * The team vault that is open, if one is. The server puts imported notes in
	 * the personal vault whichever is open, so importing from a team vault would
	 * part the notes from their images and from the vault on screen.
	 */
	get teamVaultName(): string | null {
		const open = teamsStore.vaults.find((vault) => vault.id === session.activeVaultId);
		return open && !open.isPersonal ? open.name : null;
	}

	get personalVaultId(): string | null {
		return teamsStore.vaults.find((vault) => vault.isPersonal)?.id ?? null;
	}

	/** A vault was picked in an earlier visit, and its kind is not known yet. */
	get vaultUnknown(): boolean {
		return (
			session.activeVaultId !== null &&
			!teamsStore.vaults.some((vault) => vault.id === session.activeVaultId)
		);
	}

	async checkVault(): Promise<void> {
		if (this.vaultUnknown) await teamsStore.load();
	}

	async loadSpaces(): Promise<void> {
		try {
			this.existingSpaces = (await this.api.request<{ spaces: SpaceDTO[] }>('/v1/spaces')).spaces;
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

	/** The images that go with the ticked Spaces. */
	readonly selectedImages: PlannedImage[] = $derived(
		this.plan?.images.filter((image) => !this.excluded.has(image.slug)) ?? []
	);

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
			images: this.selectedImages,
			noteCount: this.selectedNoteCount
		};
		this.controller = new AbortController();
		this.step = 'running';
		this.error = null;
		this.progress = { done: 0, total: plan.noteCount + plan.images.length, space: '' };
		try {
			this.report = await runImport(plan, {
				onConflict: this.onConflict,
				post: this.post,
				putImage: this.putImage,
				storedImages: this.storedImages,
				signal: this.controller.signal,
				onProgress: (p) => (this.progress = p)
			});
		} catch (cause) {
			// runImport reports request failures itself; this is anything else
			// (a file the browser can no longer read), shown the same way.
			this.report = {
				spaces: [],
				files: [],
				images: { added: 0, existing: 0, failed: [] },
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
