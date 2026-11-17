import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import { session } from '#lib/stores/session.svelte.js';
import type {
	MarketplacePlugin,
	MarketplacePublisher,
	MarketplaceSubmission,
	MarketplaceVersion,
	PluginCategory,
	PluginPermission
} from './types';

export const PERMISSION_OPTIONS: PluginPermission[] = [
	'memory.read',
	'memory.write',
	'vault.read',
	'vault.write',
	'network.fetch',
	'output.emit'
];

export const CATEGORY_OPTIONS: PluginCategory[] = [
	'skill',
	'connector',
	'capture',
	'memory',
	'export',
	'ui',
	'theme'
];

/** Fields of the publisher application form. */
export interface PublisherApplication {
	handle: string;
	displayName: string;
	websiteURL: string;
	bio: string;
}

/** Fields of the package submission form. */
export interface PackageDraft {
	slug: string;
	name: string;
	summary: string;
	description: string;
	category: PluginCategory;
	version: string;
	runtimeKind: 'declarative' | 'wasm';
	permissions: PluginPermission[];
	toolName: string;
	toolDescription: string;
	wasmFile: File | null;
}

export function emptyPackageDraft(): PackageDraft {
	return {
		slug: '',
		name: '',
		summary: '',
		description: '',
		category: 'skill',
		version: '1.0.0',
		runtimeKind: 'declarative',
		permissions: [],
		toolName: 'run',
		toolDescription: 'Run this extension',
		wasmFile: null
	};
}

function readBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener('error', () => reject(reader.error ?? new Error('File read failed')));
		reader.addEventListener('load', () => {
			// `readAsDataURL` only ever yields a string.
			const dataUrl = typeof reader.result === 'string' ? reader.result : '';
			resolve(dataUrl.split(',', 2)[1] ?? '');
		});
		reader.readAsDataURL(file);
	});
}

/**
 * Publisher profile and submissions, shared by the three publisher tabs.
 *
 * A module singleton rather than a per-page factory because all three tabs
 * read the same profile: moving between them should not re-apply or re-fetch
 * what is already in hand.
 */
class PublisherStore {
	publisher = $state<MarketplacePublisher | null>(null);
	submissions = $state<MarketplaceSubmission[]>([]);
	loading = $state(true);
	/** True once `load()` has run, so tabs can tell "no publisher" from "not asked yet". */
	loaded = $state(false);
	error = $state<string | null>(null);
	notice = $state<string | null>(null);

	get isVerified(): boolean {
		return this.publisher?.verified === true;
	}

	async load(): Promise<void> {
		this.loading = true;
		try {
			this.publisher = await session.api.request<MarketplacePublisher>('/v1/marketplace/publisher');
			const response = await session.api.request<{ items: MarketplaceSubmission[] }>(
				'/v1/marketplace/publisher/submissions'
			);
			this.submissions = response.items;
		} catch {
			// A 404 here just means "not a publisher yet", which is the common
			// first visit rather than a failure worth showing.
			this.publisher = null;
		} finally {
			this.loading = false;
			this.loaded = true;
		}
	}

	async apply(application: PublisherApplication): Promise<boolean> {
		this.error = null;
		try {
			this.publisher = await session.api.request<MarketplacePublisher>(
				'/v1/marketplace/publisher/apply',
				{
					method: 'POST',
					body: {
						handle: application.handle,
						displayName: application.displayName,
						websiteURL: application.websiteURL || null,
						bio: application.bio || null
					}
				}
			);
			return true;
		} catch (error) {
			this.error = isAPIError(error)
				? apiErrorMessage(error)
				: 'The publisher application could not be saved.';
			return false;
		}
	}

	/**
	 * Creates the plugin, uploads the artifact when the runtime needs one,
	 * cuts a version, and submits it for review — the four calls the publisher
	 * form has always made, in order.
	 */
	async createAndSubmit(draft: PackageDraft): Promise<boolean> {
		this.notice = null;
		const slug = encodeURIComponent(draft.slug);
		try {
			await session.api.request<MarketplacePlugin>('/v1/marketplace/publisher/plugins', {
				method: 'POST',
				body: {
					slug: draft.slug,
					name: draft.name,
					summary: draft.summary,
					description: draft.description,
					category: draft.category,
					screenshots: []
				}
			});

			let artifactKey: string | null = null;
			let artifactSHA256: string | null = null;
			let artifactSignature: string | null = null;
			if (draft.runtimeKind === 'wasm') {
				if (!draft.wasmFile) throw new Error('WASM file required');
				const bytesBase64 = await readBase64(draft.wasmFile);
				const artifact = await session.api.request<{
					artifactKey: string;
					sha256: string;
					signature: string;
				}>(`/v1/marketplace/publisher/plugins/${slug}/artifacts`, {
					method: 'POST',
					body: { fileName: draft.wasmFile.name, bytesBase64 }
				});
				artifactKey = artifact.artifactKey;
				artifactSHA256 = artifact.sha256;
				artifactSignature = artifact.signature;
			}

			const created = await session.api.request<MarketplaceVersion>(
				`/v1/marketplace/publisher/plugins/${slug}/versions`,
				{
					method: 'POST',
					body: {
						version: draft.version,
						runtimeKind: draft.runtimeKind,
						permissions: draft.permissions,
						networkHosts: [],
						configFields: [],
						artifactKey,
						artifactSHA256,
						artifactSignature,
						manifestJSON:
							draft.runtimeKind === 'wasm'
								? JSON.stringify({
										schemaVersion: 1,
										tools: [{ name: draft.toolName, description: draft.toolDescription }]
									})
								: null
					}
				}
			);

			const submitted = await session.api.request<MarketplaceSubmission>(
				`/v1/marketplace/publisher/plugins/${slug}/versions/${created.id}/submit`,
				{ method: 'POST' }
			);
			this.submissions = [submitted, ...this.submissions];
			this.notice = submitted.validationErrors.length
				? 'Validation found issues. Review them in Submissions.'
				: 'Submitted for review.';
			return true;
		} catch (error) {
			this.notice = isAPIError(error)
				? apiErrorMessage(error)
				: 'The package could not be submitted. Check that the slug and version are unique.';
			return false;
		}
	}
}

export const publisherStore = new PublisherStore();
