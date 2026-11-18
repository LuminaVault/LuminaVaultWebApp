/**
 * Backlog E8.4 part 2: the table view over note properties (spec 2026-11-16,
 * D6 and D7). A table is `POST /v1/vault/query` for a scope, with filters,
 * sort and one group; a saved view (`/v1/vault/views`) is that query plus the
 * column order. Everything here is pure or a thin request wrapper, so the
 * page and its tests share it.
 */
import type { ApiClient } from '#lib/api/client.js';
import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import type { components } from '#lib/types/generated/api.js';
import {
	PropertyRefusedError,
	RESERVED_TYPES,
	serverReason,
	type PropertyType
} from '#lib/vault/properties.js';

type Api = Pick<ApiClient, 'request'>;
type S = components['schemas'];

export type QueryScope = S['VaultQueryScope'];
export type QueryFilter = S['VaultQueryFilter'];
export type FilterOp = QueryFilter['op'];
export type QuerySort = S['VaultQuerySort'];
export type QueryRequest = S['VaultQueryRequest'];
export type QueryResponse = S['VaultQueryResponse'];
export type QueryRow = S['VaultQueryRow'];
export type QueryGroup = S['VaultQueryGroup'];
export type PresentColumn = S['VaultPropertyType'];
export type ViewColumn = S['VaultViewColumn'];
export type SavedView = S['VaultView'];
export type ViewInput = S['VaultViewInput'];

export const PAGE_SIZE = 100;
/** The server caps a view at this many (409 past it). */
export const MAX_VIEWS = 200;

export const tableEndpoints = {
	query: () => '/v1/vault/query',
	views: () => '/v1/vault/views',
	view: (id: string) => `/v1/vault/views/${encodeURIComponent(id)}`,
	propertyType: (name: string) => `/v1/vault/property-types/${encodeURIComponent(name)}`
};

/** What the table shows: the query plus the column order (empty = every column present). */
export interface TableState {
	scope: QueryScope;
	filter: QueryFilter[];
	sort: QuerySort[];
	group: string | null;
	columns: ViewColumn[];
}

export function emptyState(scope: QueryScope = {}): TableState {
	return { scope, filter: [], sort: [], group: null, columns: [] };
}

export function stateFromView(view: SavedView): TableState {
	return {
		scope: { ...view.scope },
		filter: view.filter.map((f) => ({ ...f })),
		sort: view.sort.map((s) => ({ ...s })),
		group: view.group || null,
		columns: view.columns.map((c) => ({ ...c }))
	};
}

/** A scope the server accepts: at least one of space, folder, tag. */
export function cleanScope(scope: QueryScope): QueryScope {
	const out: QueryScope = {};
	if (scope.spaceId?.trim()) out.spaceId = scope.spaceId.trim();
	const folder = scope.folder?.trim().replace(/^\/+|\/+$/g, '');
	if (folder) out.folder = folder;
	const tag = scope.tag?.trim().replace(/^#/, '');
	if (tag) out.tag = tag;
	return out;
}

export function hasScope(scope: QueryScope): boolean {
	return Object.keys(cleanScope(scope)).length > 0;
}

export function scopeLabel(scope: QueryScope): string {
	const s = cleanScope(scope);
	const parts: string[] = [];
	if (s.folder) parts.push(`${s.folder}/`);
	if (s.tag) parts.push(`#${s.tag}`);
	if (s.spaceId) parts.push('a Space');
	return parts.join(' · ') || 'No scope';
}

/** Ops that take no value. */
export function opNeedsValue(op: FilterOp): boolean {
	return op !== 'isEmpty' && op !== 'isNotEmpty';
}

/** The ops that make sense for a type (the server refuses the rest). */
export function opsFor(type: PropertyType): FilterOp[] {
	switch (type) {
		case 'number':
		case 'date':
		case 'datetime':
			return ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'isEmpty', 'isNotEmpty'];
		case 'text':
		case 'url':
		case 'multiselect':
			return ['eq', 'neq', 'contains', 'isEmpty', 'isNotEmpty'];
		default:
			return ['eq', 'neq', 'isEmpty', 'isNotEmpty'];
	}
}

export const OP_LABELS: Record<FilterOp, string> = {
	eq: 'is',
	neq: 'is not',
	contains: 'contains',
	gt: '>',
	gte: '≥',
	lt: '<',
	lte: '≤',
	isEmpty: 'is empty',
	isNotEmpty: 'is not empty'
};

export function queryRequest(state: TableState, cursor?: string): QueryRequest {
	const req: QueryRequest = { scope: cleanScope(state.scope), limit: PAGE_SIZE };
	const filter = state.filter.filter((f) => f.property && (!opNeedsValue(f.op) || f.value !== ''));
	if (filter.length) {
		req.filter = filter.map((f) => (opNeedsValue(f.op) ? f : { property: f.property, op: f.op }));
	}
	if (state.sort.length) req.sort = state.sort.slice(0, 3);
	if (state.group) req.group = state.group;
	if (cursor) req.cursor = cursor;
	return req;
}

export function viewInput(name: string, state: TableState): ViewInput {
	const req = queryRequest(state);
	const input: ViewInput = { name: name.trim(), scope: req.scope, columns: state.columns };
	if (req.filter) input.filter = req.filter;
	if (req.sort) input.sort = req.sort;
	if (req.group) input.group = req.group;
	return input;
}

/** A refusal (bad filter, bad view) carries the server's reason. */
function refusal(err: unknown): unknown {
	if (
		isAPIError(err) &&
		err.kind === 'httpError' &&
		[400, 409, 422].includes(err.statusCode ?? 0)
	) {
		return new PropertyRefusedError(serverReason(err.data) ?? apiErrorMessage(err));
	}
	return err;
}

/** Property names are the notes' own keys: every call reads them as sent. */
const asIs = { responseKeys: 'asIs' } as const;

export async function runQuery(api: Api, req: QueryRequest): Promise<QueryResponse> {
	try {
		return await api.request<QueryResponse>(tableEndpoints.query(), {
			method: 'POST',
			body: req,
			...asIs
		});
	} catch (err) {
		throw refusal(err);
	}
}

export async function listViews(api: Api): Promise<SavedView[]> {
	const out = await api.request<S['VaultViewsResponse']>(tableEndpoints.views(), asIs);
	return out.views ?? [];
}

export async function saveView(api: Api, input: ViewInput, id?: string): Promise<SavedView> {
	try {
		return await api.request<SavedView>(id ? tableEndpoints.view(id) : tableEndpoints.views(), {
			method: id ? 'PUT' : 'POST',
			body: input,
			...asIs
		});
	} catch (err) {
		throw refusal(err);
	}
}

export async function deleteView(api: Api, id: string): Promise<void> {
	await api.request(tableEndpoints.view(id), { method: 'DELETE' });
}

export async function setPropertyType(
	api: Api,
	name: string,
	type: PropertyType,
	options: string[] = []
): Promise<void> {
	try {
		await api.request(tableEndpoints.propertyType(name), {
			method: 'PUT',
			body: type === 'select' || type === 'multiselect' ? { type, options } : { type },
			...asIs
		});
	} catch (err) {
		throw refusal(err);
	}
}

/** Reserved names keep their type (D3): the column menu doesn't offer a change. */
export function typeIsFixed(name: string): boolean {
	return name.toLowerCase() in RESERVED_TYPES;
}

export interface Column {
	name: string;
	type: PropertyType;
	options: string[];
	width?: number;
}

/**
 * The columns to draw: the view's order when it has one (a hidden column is
 * one left out), else every property present in scope. A view column no note
 * in scope has any more is still drawn, empty, so the view keeps its shape.
 */
export function visibleColumns(present: PresentColumn[], order: ViewColumn[]): Column[] {
	const byName = new Map(present.map((c) => [c.name, c]));
	if (order.length === 0) return present.map((c) => ({ ...c, options: c.options ?? [] }));
	return order.map((c) => {
		const p = byName.get(c.property);
		return {
			name: c.property,
			type: p?.type ?? RESERVED_TYPES[c.property.toLowerCase()] ?? 'text',
			options: p?.options ?? [],
			...(c.width ? { width: c.width } : {})
		};
	});
}

/** Columns present in scope that the view leaves out, to offer back. */
export function hiddenColumns(present: PresentColumn[], order: ViewColumn[]): string[] {
	if (order.length === 0) return [];
	const shown = new Set(order.map((c) => c.property));
	return present.map((c) => c.name).filter((n) => !shown.has(n));
}

/** Hide one column: an implicit "all" order becomes explicit first. */
export function hideColumn(
	present: PresentColumn[],
	order: ViewColumn[],
	name: string
): ViewColumn[] {
	const base = order.length ? order : present.map((c) => ({ property: c.name }));
	return base.filter((c) => c.property !== name);
}

export function showColumn(order: ViewColumn[], name: string): ViewColumn[] {
	if (order.length === 0 || order.some((c) => c.property === name)) return order;
	return [...order, { property: name }];
}

export function moveColumn(
	present: PresentColumn[],
	order: ViewColumn[],
	name: string,
	by: -1 | 1
): ViewColumn[] {
	const base = order.length ? [...order] : present.map((c) => ({ property: c.name }));
	const i = base.findIndex((c) => c.property === name);
	const j = i + by;
	if (i < 0 || j < 0 || j >= base.length) return base;
	[base[i], base[j]] = [base[j], base[i]];
	return base;
}

/** Sort by one column from its header: ascending, then descending, then off. */
export function cycleSort(sort: QuerySort[], name: string): QuerySort[] {
	const current = sort.find((s) => s.property === name);
	if (!current) return [{ property: name, dir: 'asc' }];
	if (current.dir === 'asc') return [{ property: name, dir: 'desc' }];
	return [];
}

export function sortDir(sort: QuerySort[], name: string): 'asc' | 'desc' | null {
	return sort.find((s) => s.property === name)?.dir ?? null;
}

/**
 * The key a row's group value compares by. The server orders rows by the
 * group first, so a header goes wherever the key changes. A date groups by
 * day; a list by its items as written.
 */
export function groupKey(value: unknown, type: PropertyType): string {
	if (value === null || value === undefined || value === '') return '';
	if (Array.isArray(value)) return value.length ? JSON.stringify(value) : '';
	if ((type === 'date' || type === 'datetime') && typeof value === 'string') {
		return value.slice(0, 10);
	}
	return JSON.stringify(value);
}

export function groupLabel(value: unknown, type: PropertyType): string {
	if (value === null || value === undefined || value === '') return 'No value';
	if (Array.isArray(value)) return value.length ? value.map(String).join(', ') : 'No value';
	if (type === 'checkbox') return value === true ? 'Yes' : 'No';
	if ((type === 'date' || type === 'datetime') && typeof value === 'string')
		return value.slice(0, 10);
	return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The server's count for a group key, when it sent one (lists count per item). */
export function groupCount(
	groups: QueryGroup[] | undefined,
	value: unknown,
	type: PropertyType
): number | null {
	if (!groups || Array.isArray(value)) return null;
	const key = groupKey(value, type);
	return groups.find((g) => groupKey(g.value, type) === key)?.count ?? null;
}

/** The note's name for the first column: its path without folder or `.md`. */
export function noteName(path: string): string {
	return (path.split('/').pop() ?? path).replace(/\.md$/i, '');
}
