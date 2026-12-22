/**
 * Runs an `ImportPlan` against `POST /v1/import/vault-bulk`, one request per
 * batch, and gathers what the server says happened to every file. The images
 * follow, one upload each, once their Space exists.
 *
 * Re-running is safe by design: the server skips a file whose bytes are
 * already there (`unchanged`), so after a failure or a cancel the user starts
 * the same import again rather than resuming from a cursor.
 */

import { isAPIError } from '#lib/api/errors.js';
import type { components } from '#lib/types/generated/api.js';
import { batches, planImages, type ImportPlan, type PlannedImage, type SpacePlan } from './plan';

export type BulkRequest = components['schemas']['VaultBulkImportRequest'];
export type BulkResponse = components['schemas']['VaultBulkImportResponse'];
export type FileStatus = components['schemas']['VaultBulkImportFileResult']['status'];
export type OnConflict = BulkRequest['onConflict'];

export interface FileOutcome {
	/** The path in the picked folder. */
	path: string;
	savedPath?: string;
	status: FileStatus;
}

export interface SpaceOutcome {
	name: string;
	slug: string;
	spaceID?: string;
	counts: Partial<Record<FileStatus, number>>;
}

export interface ImportProgress {
	done: number;
	total: number;
	space: string;
	/** The notes are in and the images are being sent. */
	images?: boolean;
}

export interface ImageOutcome {
	added: number;
	/** A file with that name was there already, and was left as it is. */
	existing: number;
	/** Paths in the picked folder. */
	failed: string[];
}

export interface ImportReport {
	spaces: SpaceOutcome[];
	files: FileOutcome[];
	images: ImageOutcome;
	/** Set when the run stopped early; files after the stop are not in `files`. */
	stopped?: { reason: 'cancelled' | 'error'; message?: string };
}

export interface RunOptions {
	onConflict: OnConflict;
	/** Sends one batch; the page passes the session's API client. */
	post(body: BulkRequest): Promise<BulkResponse>;
	/** Stores one image. `existing` when the name is taken and `replace` is off. */
	putImage(image: PlannedImage, spaceID: string, replace: boolean): Promise<'added' | 'existing'>;
	onProgress?(progress: ImportProgress): void;
	/** Checked between batches: a batch in flight always finishes. */
	signal?: AbortSignal;
	/** Waits out a rate limit; injectable so tests do not sleep. */
	sleep?: (ms: number) => Promise<void>;
}

const MAX_RATE_LIMIT_RETRIES = 5;

export async function runImport(plan: ImportPlan, options: RunOptions): Promise<ImportReport> {
	const sleep =
		options.sleep ??
		((ms: number) =>
			new Promise((r) => {
				setTimeout(r, ms);
			}));
	const report: ImportReport = {
		spaces: [],
		files: [],
		images: { added: 0, existing: 0, failed: [] }
	};
	const images = planImages(plan, plan.spaces);
	const imageCount = [...images.values()].reduce((n, list) => n + list.length, 0);
	const total = plan.noteCount + imageCount;
	let done = 0;

	for (const space of plan.spaces) {
		const outcome: SpaceOutcome = { name: space.name, slug: space.slug, counts: {} };
		report.spaces.push(outcome);
		for (const batch of batches(space.files)) {
			if (options.signal?.aborted) {
				report.stopped = { reason: 'cancelled' };
				return report;
			}
			options.onProgress?.({ done, total, space: space.name });
			let response: BulkResponse;
			try {
				const body = await batchBody(space, batch, options.onConflict);
				response = await waitingOutLimits(() => options.post(body), sleep);
			} catch (cause) {
				report.stopped = { reason: 'error', message: describe(cause) };
				return report;
			}
			outcome.spaceID = response.spaceID;
			outcome.slug = response.spaceSlug;
			// The server answers in request order, one entry per file; the
			// planned file's own path is what the user recognises.
			response.files.forEach((result, index) => {
				const path = batch[index]?.source.path ?? result.path;
				report.files.push({ path, savedPath: result.savedPath, status: result.status });
				outcome.counts[result.status] = (outcome.counts[result.status] ?? 0) + 1;
			});
			done += batch.length;
		}
	}

	for (const [index, { spaceID }] of report.spaces.entries()) {
		// By the planned slug: the server's answer may have changed the other.
		for (const image of (spaceID && images.get(plan.spaces[index].slug)) || []) {
			if (options.signal?.aborted) {
				report.stopped = { reason: 'cancelled' };
				return report;
			}
			options.onProgress?.({ done, total, space: '', images: true });
			try {
				const result = await waitingOutLimits(
					() => options.putImage(image, spaceID ?? '', options.onConflict === 'overwrite'),
					sleep
				);
				report.images[result] += 1;
			} catch (cause) {
				if (!isRefusal(cause)) {
					report.stopped = { reason: 'error', message: describe(cause) };
					return report;
				}
				report.images.failed.push(image.source.path);
			}
			done += 1;
		}
	}
	options.onProgress?.({ done, total, space: '' });
	return report;
}

/** The server refused this one file. Anything else would stop the next as well. */
function isRefusal(cause: unknown): boolean {
	return isAPIError(cause) && cause.kind === 'httpError' && cause.statusCode < 500;
}

async function batchBody(
	space: SpacePlan,
	batch: SpacePlan['files'],
	onConflict: OnConflict
): Promise<BulkRequest> {
	const files = await Promise.all(
		batch.map(async (file) => ({ path: file.pathInSpace, content: await file.source.read() }))
	);
	return { space: space.name, files, onConflict };
}

async function waitingOutLimits<T>(
	send: () => Promise<T>,
	sleep: (ms: number) => Promise<void>
): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await send();
		} catch (cause) {
			if (isAPIError(cause) && cause.kind === 'rateLimited' && attempt < MAX_RATE_LIMIT_RETRIES) {
				await sleep(Math.max(cause.retryAfter ?? 0, 5) * 1_000);
				continue;
			}
			throw cause;
		}
	}
}

function describe(cause: unknown): string {
	if (isAPIError(cause)) {
		switch (cause.kind) {
			case 'httpError':
				return cause.statusCode === 413
					? 'A batch was too large for the server.'
					: cause.statusCode === 507
						? 'The vault is out of storage.'
						: `The server refused a batch (HTTP ${cause.statusCode}).`;
			case 'networkFailure':
				return 'The connection dropped.';
			case 'rateLimited':
				return 'The server is busy. Try again in a minute.';
			case 'unauthorized':
				return 'Your session expired. Sign in and run the import again.';
			case 'decodingFailed':
			case 'encodingFailed':
			case 'invalidURL':
			case 'paymentRequired':
				// No wording of their own: the generic line below covers them.
				break;
		}
	}
	return cause instanceof Error ? cause.message : 'The import stopped.';
}

/** Statuses that mean the note is in the vault after this run. */
export const LANDED: readonly FileStatus[] = ['imported', 'updated', 'unchanged'];

/** Statuses worth showing the user one by one. */
export const NEEDS_ATTENTION: readonly FileStatus[] = ['exists', 'collision', 'failed'];
