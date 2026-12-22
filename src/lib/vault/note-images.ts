/**
 * Fills in the images `renderNoteMarkdown` left without a `src`.
 *
 * Vault images are fetched with the user's token and shown from memory, as they
 * scroll into view. Images on other sites are shown only when asked for.
 */
import type { ApiClient } from '#lib/api/client.js';
import { isAPIError } from '#lib/api/errors.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { VaultListResponse } from '#lib/parity/types.js';
import {
	closestNamed,
	directPaths,
	searchName,
	type ImageReference,
	type NotePlace
} from '#lib/vault/image-paths.js';

type Api = Pick<ApiClient, 'request' | 'requestBlob'>;

const VAULT_IMAGES = 'img[data-vault-src]';
const REMOTE_IMAGES = 'img[data-remote-src]';

function isNotFound(error: unknown): boolean {
	return isAPIError(error) && error.kind === 'httpError' && error.statusCode === 404;
}

/** The bytes of the image a note refers to, or null when the vault has none. */
export async function loadVaultImage(
	api: Api,
	reference: ImageReference,
	note: NotePlace
): Promise<Blob | null> {
	const tried = directPaths(reference, note);
	for (const path of tried) {
		try {
			return await api.requestBlob(parityEndpoints.vault.file(path));
		} catch (error) {
			if (!isNotFound(error)) throw error;
		}
	}
	const name = searchName(reference.target);
	if (!name) return null;
	const { files } = await api.request<VaultListResponse>(
		// The slash keeps `my-photo.png` from filling the page for `photo.png`.
		parityEndpoints.vault.files({ q: `/${name}`, limit: 100 })
	);
	// That slash also hides a file at the vault's root, so it is asked for by name.
	const path = closestNamed(files, name, note)?.path ?? name;
	if (tried.includes(path)) return null;
	try {
		return await api.requestBlob(parityEndpoints.vault.file(path));
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
}

const MAX_WAITS = 3;

/**
 * `loadVaultImage`, waiting when the server says there were too many requests:
 * a note can hold more images than it serves in one go.
 */
export async function loadPatiently(
	load: () => Promise<Blob | null>,
	stopped: () => boolean,
	sleep = (ms: number) =>
		new Promise<void>((resolve) => {
			setTimeout(resolve, ms);
		})
): Promise<Blob | null> {
	for (let waits = 0; ; waits++) {
		try {
			return await load();
		} catch (error) {
			const limited = isAPIError(error) && error.kind === 'rateLimited';
			if (!limited || waits === MAX_WAITS || stopped()) throw error;
			await sleep(Math.min(Math.max(error.retryAfter ?? 20, 1), 60) * 1000);
			if (stopped()) return null;
		}
	}
}

/** Says in place of the picture why there is none. Returns how to take it back. */
function showProblem(image: HTMLImageElement, message: string): () => void {
	const alt = image.alt;
	image.removeAttribute('src');
	image.dataset.state = 'failed';
	image.alt = message;
	return () => {
		image.alt = alt;
		delete image.dataset.state;
	};
}

function nameOf(path: string): string {
	return path.split('/').pop() || path;
}

/** Loads the vault images under `root`. Call the result before `root` changes. */
export function showVaultImages(root: HTMLElement, api: Api, note: NotePlace): () => void {
	let stopped = false;
	const undo: (() => void)[] = [];

	async function load(image: HTMLImageElement) {
		const target = image.dataset.vaultSrc ?? '';
		const name = nameOf(target);
		try {
			const embed = image.dataset.embed !== undefined;
			const blob = await loadPatiently(
				() => loadVaultImage(api, { target, embed }, note),
				() => stopped
			);
			if (stopped) return;
			if (!blob) {
				undo.push(showProblem(image, `Image not found: ${name}`));
				return;
			}
			const url = URL.createObjectURL(blob);
			undo.push(() => {
				URL.revokeObjectURL(url);
				image.removeAttribute('src');
			});
			image.addEventListener(
				'error',
				() => {
					// HEIC, for one, opens in Safari only.
					if (!stopped) undo.push(showProblem(image, `This browser cannot show ${name}`));
				},
				{ once: true }
			);
			delete image.dataset.state;
			image.src = url;
		} catch {
			if (!stopped) undo.push(showProblem(image, `Could not load ${name}`));
		}
	}

	const observer = new IntersectionObserver((entries) => {
		for (const entry of entries) {
			if (!entry.isIntersecting) continue;
			observer.unobserve(entry.target);
			if (entry.target instanceof HTMLImageElement) void load(entry.target);
		}
	});
	for (const image of root.querySelectorAll<HTMLImageElement>(VAULT_IMAGES)) {
		image.dataset.state = 'loading';
		observer.observe(image);
	}

	return () => {
		stopped = true;
		observer.disconnect();
		for (const step of undo.reverse()) step();
	};
}

/** The addresses of the images under `root` that are on other sites. */
export function remoteAddresses(root: HTMLElement): string[] {
	return [...root.querySelectorAll<HTMLImageElement>(REMOTE_IMAGES)].map(
		(image) => image.dataset.remoteSrc ?? ''
	);
}

/** Loads the images on other sites, or leaves a labelled box for each. */
export function showRemoteImages(root: HTMLElement, allowed: boolean): () => void {
	const undo: (() => void)[] = [];
	for (const image of root.querySelectorAll<HTMLImageElement>(REMOTE_IMAGES)) {
		const src = image.dataset.remoteSrc ?? '';
		const host = URL.canParse(src) ? new URL(src).hostname : 'another site';
		if (!allowed) {
			undo.push(showProblem(image, image.alt || `Image from ${host}`));
			image.dataset.state = 'held';
			continue;
		}
		const failed = () => undo.push(showProblem(image, `Could not load the image from ${host}`));
		image.addEventListener('error', failed, { once: true });
		// The other site learns nothing about where the picture is shown.
		image.referrerPolicy = 'no-referrer';
		image.loading = 'lazy';
		image.src = src;
		undo.push(() => {
			image.removeEventListener('error', failed);
			image.removeAttribute('src');
		});
	}
	return () => {
		for (const step of undo.reverse()) step();
	};
}

const ALWAYS_SHOW_KEY = 'lv-note-remote-images';

/** Whether this browser was told to always load images from other sites. */
export function alwaysShowsRemoteImages(): boolean {
	try {
		return localStorage.getItem(ALWAYS_SHOW_KEY) === 'always';
	} catch {
		return false;
	}
}

export function setAlwaysShowRemoteImages(always: boolean): void {
	try {
		if (always) localStorage.setItem(ALWAYS_SHOW_KEY, 'always');
		else localStorage.removeItem(ALWAYS_SHOW_KEY);
	} catch {
		// Storage is blocked: the choice lasts for this note.
	}
}
