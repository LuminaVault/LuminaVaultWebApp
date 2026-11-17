import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';
import { ALL_CATEGORIES_SLUG } from './constants';

export type SpaceDTO = components['schemas']['SpaceDTO'];
export type SpaceCreateRequest = components['schemas']['SpaceCreateRequest'];
export type SpaceUpdateRequest = components['schemas']['SpaceUpdateRequest'];

export interface SpaceEditorPayload {
	name: string;
	slug: string;
	icon: string;
	color?: string | null;
	category?: string | null;
	description?: string | null;
}

export class SpacesViewModel {
	spaces = $state<SpaceDTO[]>([]);
	selectedCategory = $state(ALL_CATEGORIES_SLUG);
	searchQuery = $state('');
	isLoading = $state(false);
	error = $state<string | null>(null);

	get categories(): string[] {
		const unique = [
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Deduplicates into the array on the next line; the Set itself never escapes.
			...new Set(
				this.spaces
					.map((s) => s.category)
					.filter((category): category is string => Boolean(category))
			)
		].sort();
		return [ALL_CATEGORIES_SLUG, ...unique];
	}

	get visibleSpaces(): SpaceDTO[] {
		const query = this.searchQuery.trim().toLowerCase();
		return this.spaces.filter((space) => {
			const categoryMatches =
				this.selectedCategory === ALL_CATEGORIES_SLUG || space.category === this.selectedCategory;
			const queryMatches =
				query.length === 0 ||
				space.name.toLowerCase().includes(query) ||
				space.slug.toLowerCase().includes(query) ||
				(space.description ?? '').toLowerCase().includes(query);
			return categoryMatches && queryMatches;
		});
	}

	findById(id: string): SpaceDTO | undefined {
		return this.spaces.find((s) => s.id === id);
	}

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const response = await session.api.request<{ spaces: SpaceDTO[] }>('/v1/spaces');
			this.spaces = [...response.spaces].sort((a, b) =>
				a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
			);
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	async fetchOne(id: string): Promise<SpaceDTO> {
		const cached = this.findById(id);
		if (cached) return cached;

		const space = await session.api.request<SpaceDTO>(`/v1/spaces/${id}`);
		const idx = this.spaces.findIndex((s) => s.id === id);
		if (idx >= 0) this.spaces[idx] = space;
		else this.spaces.push(space);
		return space;
	}

	async create(payload: SpaceEditorPayload): Promise<SpaceDTO> {
		this.error = null;
		const body: SpaceCreateRequest = {
			name: payload.name,
			slug: payload.slug,
			description: payload.description ?? undefined,
			color: payload.color ?? undefined,
			icon: payload.icon,
			category: payload.category ?? undefined
		};
		const created = await session.api.request<SpaceDTO>('/v1/spaces', {
			method: 'POST',
			body
		});
		this.spaces = [...this.spaces, created].sort((a, b) =>
			a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
		);
		return created;
	}

	async update(id: string, payload: SpaceEditorPayload): Promise<SpaceDTO> {
		this.error = null;
		const body: SpaceUpdateRequest = {
			name: payload.name,
			description: payload.description ?? undefined,
			color: payload.color ?? undefined,
			icon: payload.icon,
			category: payload.category ?? ''
		};
		const updated = await session.api.request<SpaceDTO>(`/v1/spaces/${id}`, {
			method: 'PUT',
			body
		});
		const idx = this.spaces.findIndex((s) => s.id === id);
		if (idx >= 0) {
			const next = [...this.spaces];
			next[idx] = updated;
			this.spaces = next;
		}
		return updated;
	}

	async delete(id: string): Promise<void> {
		const previous = this.spaces;
		this.spaces = this.spaces.filter((s) => s.id !== id);
		this.error = null;

		try {
			await session.api.request<Record<string, never>>(`/v1/spaces/${id}`, { method: 'DELETE' });
		} catch (err) {
			this.spaces = previous;
			this.error = friendlyLoadError(err);
			throw err;
		}
	}
}

export const spacesVm = new SpacesViewModel();
