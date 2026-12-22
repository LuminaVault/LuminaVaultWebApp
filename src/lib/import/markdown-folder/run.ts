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
import { batches, type ImportPlan, type PlannedImage, type SpacePlan } from './plan';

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
	/** The server asked for a pause. */
	waiting?: boolean;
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
	/** The names of images already in a Space, so that they are not sent again. */
	storedImages?(slug: string, images: PlannedImage[]): Promise<ReadonlySet<string>>;
	onProgress?(progress: ImportProgress): void;
	/** Checked between batches and images: one in flight always finishes. */
	signal?: AbortSignal;
	/** Waits out a rate limit; injectable so tests do not sleep. */
	sleep?: (ms: number) => Promise<void>;
}

const MAX_RATE_LIMIT_RETRIES = 5;
/** When the server does not say how long: five of these outlast its one-minute window. */
const DEFAULT_WAIT_SECONDS = 15;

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
	const total = plan.noteCount + plan.images.length;
	let done = 0;

	const send = <T>(request: () => Promise<T>, progress: ImportProgress): Promise<T> => {
		options.onProgress?.(progress);
		return waitingOutLimits(request, options.signal, async (ms) => {
			options.onProgress?.({ ...progress, waiting: true });
			await sleep(ms);
			options.onProgress?.(progress);
		});
	};
	const stop = (cause: unknown): ImportReport => {
		// Stopped by the user while waiting for the server.
		const cancelled = options.signal?.aborted && isAPIError(cause) && cause.kind === 'rateLimited';
		report.stopped = cancelled
			? { reason: 'cancelled' }
			: { reason: 'error', message: describe(cause) };
		return report;
	};

	for (const space of plan.spaces) {
		const outcome: SpaceOutcome = { name: space.name, slug: space.slug, counts: {} };
		report.spaces.push(outcome);
		for (const batch of batches(space.files)) {
			if (options.signal?.aborted) {
				report.stopped = { reason: 'cancelled' };
				return report;
			}
			let response: BulkResponse;
			try {
				const body = await batchBody(space, batch, options.onConflict);
				response = await send(() => options.post(body), { done, total, space: space.name });
			} catch (cause) {
				return stop(cause);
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

	for (const [index, { spaceID, slug }] of report.spaces.entries()) {
		// By the planned slug: the server may have answered with another.
		const images = plan.images.filter((image) => image.slug === plan.spaces[index].slug);
		if (!spaceID || images.length === 0) continue;
		const replace = options.onConflict === 'overwrite';
		const stored = (!replace && (await options.storedImages?.(slug, images))) || new Set<string>();
		for (const image of images) {
			if (options.signal?.aborted) {
				report.stopped = { reason: 'cancelled' };
				return report;
			}
			if (stored.has(image.name)) {
				report.images.existing += 1;
				done += 1;
				continue;
			}
			try {
				const result = await send(() => options.putImage(image, spaceID, replace), {
					done,
					total,
					space: '',
					images: true
				});
				report.images[result] += 1;
			} catch (cause) {
				if (!isRefusal(cause)) return stop(cause);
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
	signal: AbortSignal | undefined,
	pause: (ms: number) => Promise<void>
): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await send();
		} catch (cause) {
			const limited = isAPIError(cause) && cause.kind === 'rateLimited';
			if (!limited || attempt >= MAX_RATE_LIMIT_RETRIES || signal?.aborted) throw cause;
			const seconds = Math.max(cause.retryAfter ?? DEFAULT_WAIT_SECONDS, 5);
			await Promise.race([pause(seconds * 1_000), aborted(signal)]);
			if (signal?.aborted) throw cause;
		}
	}
}

/** Settles when the user stops the import; never, without a signal. */
function aborted(signal: AbortSignal | undefined): Promise<void> {
	return new Promise((resolve) => {
		if (signal?.aborted) resolve();
		signal?.addEventListener('abort', () => resolve(), { once: true });
	});
}

function describe(cause: unknown): string {
	if (isAPIError(cause)) {
		switch (cause.kind) {
			case 'httpError':
				return cause.statusCode === 413
					? 'A batch was too large for the server.'
					: cause.statusCode === 507
						? 'The vault is out of storage.'
						: cause.statusCode >= 500
							? `The server had a problem (HTTP ${cause.statusCode}).`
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
