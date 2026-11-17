/**
 * Putting a file through the ingestion pipeline.
 *
 * Ingestion is the path that gets a file *understood* rather than merely
 * stored: Hermes reads it, so a photo of a whiteboard or a PDF becomes text you
 * can search and that chat can ground on. A raw upload to `/v1/vault/files`
 * stores the bytes and nothing else.
 *
 * The part worth knowing, because it is not obvious from the endpoint names:
 * **the vault row is created when the item is completed, not when Hermes
 * finishes.** `MultimodalIngestionService.complete` assembles the chunks,
 * writes the file, and saves a `VaultFile` row before handing off for
 * processing. So a file is in the vault as soon as it has uploaded; the
 * enrichment that follows adds meaning, not the file itself.
 *
 * Extracted from `/import`, which had the only copy and is now one of two
 * callers.
 */

import { sha256 } from 'js-sha256';
import type { ApiClient } from '#lib/api/client.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { components } from '#lib/types/generated/api.js';

export type IngestionBatch = components['schemas']['IngestionBatchDTO'];
export type IngestionItem = components['schemas']['IngestionItemDTO'];

/**
 * The server checks this against what it assembles and rejects a mismatch, so
 * it is the integrity check for a chunked upload rather than a formality.
 *
 * Yields to the event loop between chunks: hashing a large file in one go
 * blocks the main thread long enough to freeze the page.
 */
export async function contentSHA256(file: File): Promise<string> {
	const digest = sha256.create();
	const chunkSize = 4 * 1024 * 1024;
	for (let offset = 0; offset < file.size; offset += chunkSize) {
		digest.update(new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer()));
		await new Promise((resolve) => {
			setTimeout(resolve, 0);
		});
	}
	return digest.hex();
}

export interface CreateBatchInput {
	files?: File[];
	urls?: string[];
	spaceID?: string | null;
}

export async function createBatch(
	api: ApiClient,
	{ files = [], urls = [], spaceID }: CreateBatchInput
): Promise<IngestionBatch> {
	const fileItems = await Promise.all(
		files.map(async (file) => ({
			kind: 'file',
			fileName: file.name,
			contentType: file.type || 'application/octet-stream',
			sizeBytes: file.size,
			sha256: await contentSHA256(file)
		}))
	);

	return await api.request<IngestionBatch>(parityEndpoints.ingestions.create(), {
		method: 'POST',
		body: {
			spaceID: spaceID || undefined,
			items: [...fileItems, ...urls.map((url) => ({ kind: 'url', url }))]
		}
	});
}

export interface UploadChunksOptions {
	batchID: string;
	itemID: string;
	file: File;
	chunkSize: number;
	/** Resume point, so an interrupted upload does not resend what landed. */
	startIndex?: number;
	onProgress?: (percent: number) => void;
}

export async function uploadChunks(
	api: ApiClient,
	{ batchID, itemID, file, chunkSize, startIndex = 0, onProgress }: UploadChunksOptions
): Promise<void> {
	let index = startIndex;
	for (let offset = index * chunkSize; offset < file.size; offset += chunkSize, index += 1) {
		const chunk = file.slice(offset, Math.min(file.size, offset + chunkSize));
		await api.request(parityEndpoints.ingestions.chunk(batchID, itemID, index), {
			method: 'PUT',
			rawBody: chunk,
			headers: { 'Content-Type': 'application/octet-stream' }
		});
		onProgress?.(Math.round((Math.min(file.size, offset + chunk.size) / file.size) * 100));
	}
}

export async function completeItem(
	api: ApiClient,
	batchID: string,
	itemID: string
): Promise<IngestionBatch> {
	return await api.request<IngestionBatch>(parityEndpoints.ingestions.complete(batchID, itemID), {
		method: 'POST'
	});
}

export interface IngestedFile {
	batchID: string;
	itemID: string;
	/** Set once the item completes; the vault row exists from that point. */
	vaultFileID?: string;
}

/**
 * The one-file case, start to finish.
 *
 * `/import` keeps its own loop because it batches, persists resumable uploads
 * to IndexedDB and reports per-file progress. This is the composer's path:
 * one file, no resume, done when it returns.
 */
export async function ingestFile(
	api: ApiClient,
	file: File,
	spaceID?: string | null
): Promise<IngestedFile> {
	const batch = await createBatch(api, { files: [file], spaceID });
	const item = batch.items.find((candidate) => candidate.kind === 'file');
	if (!item) throw new Error('The server accepted the capture but listed no file to upload.');

	await uploadChunks(api, {
		batchID: batch.id,
		itemID: item.id,
		file,
		chunkSize: batch.chunkSizeBytes
	});
	const completed = await completeItem(api, batch.id, item.id);

	return {
		batchID: batch.id,
		itemID: item.id,
		vaultFileID: completed.items.find((candidate) => candidate.id === item.id)?.vaultFileID
	};
}
