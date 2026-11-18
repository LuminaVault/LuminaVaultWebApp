/**
 * Backlog E8.4: note properties on the web (spec 2026-11-16, D5 and D7).
 *
 * A note's frontmatter is its properties. The server indexes them into
 * `VaultFileDTO.properties`, and `PATCH /v1/vault/properties` edits only the
 * changed keys' lines, with `If-Match` so an edit made elsewhere is never
 * overwritten. The whole feature sits behind `VAULT_PROPERTIES_ENABLED`; while
 * it is off the routes answer 404 and the web shows nothing.
 */
import type { ApiClient } from '#lib/api/client.js';
import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import type { components } from '#lib/types/generated/api.js';
import type { VaultFile } from '#lib/parity/types.js';
import { NoteConflictError } from '#lib/vault/editor.js';

type Api = Pick<ApiClient, 'request'>;

export type PropertyType = components['schemas']['VaultPropertyType']['type'];
export type PropertyValue = string | number | boolean | null | (string | number | boolean | null)[];

export const PROPERTY_TYPES: PropertyType[] = [
	'text',
	'number',
	'select',
	'multiselect',
	'date',
	'datetime',
	'checkbox',
	'url'
];

/** Names whose type is fixed by the server (D3). `due` takes a date or a datetime. */
export const RESERVED_TYPES: Record<string, PropertyType> = {
	title: 'text',
	tags: 'multiselect',
	due: 'date',
	done: 'checkbox'
};

export const propertiesEndpoints = {
	patch: (path: string) => `/v1/vault/properties?path=${encodeURIComponent(path)}`,
	types: () => '/v1/vault/property-types',
	type: (name: string) => `/v1/vault/property-types/${encodeURIComponent(name)}`
};

export interface PropertyTypes {
	/** The declared type for a name, else a reserved name's, else text. */
	typeOf(name: string): PropertyType;
	options(name: string): string[];
}

export function propertyTypes(list: components['schemas']['VaultPropertyType'][]): PropertyTypes {
	const byName = new Map(list.map((t) => [t.name.toLowerCase(), t]));
	return {
		typeOf: (name) =>
			byName.get(name.toLowerCase())?.type ?? RESERVED_TYPES[name.toLowerCase()] ?? 'text',
		options: (name) => byName.get(name.toLowerCase())?.options ?? []
	};
}

/** The vault's property types, or null while properties are off (404). */
export async function loadPropertyTypes(api: Api): Promise<PropertyTypes | null> {
	try {
		const out = await api.request<components['schemas']['VaultPropertyTypesResponse']>(
			propertiesEndpoints.types(),
			{ responseKeys: 'asIs' }
		);
		return propertyTypes(out.types ?? []);
	} catch (err) {
		if (isAPIError(err) && err.kind === 'httpError' && err.statusCode === 404) return null;
		throw err;
	}
}

export class PropertyRefusedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'PropertyRefusedError';
	}
}

/**
 * Sets and removes properties on `path`. `baseSha` is the version on screen;
 * a newer one on the server is a NoteConflictError. A value the server
 * refuses (wrong type, invalid YAML in the note) is a PropertyRefusedError
 * with the server's reason.
 */
export async function patchProperties(
	api: Api,
	path: string,
	change: { set?: Record<string, PropertyValue>; unset?: string[] },
	baseSha: string | null
): Promise<VaultFile> {
	const headers: Record<string, string> = {};
	if (baseSha) headers['If-Match'] = `"${baseSha}"`;
	try {
		return await api.request<VaultFile>(propertiesEndpoints.patch(path), {
			method: 'PATCH',
			body: change,
			headers,
			// Property names are the note's own keys: never re-case them.
			responseKeys: 'asIs'
		});
	} catch (err) {
		if (isAPIError(err) && err.kind === 'httpError') {
			if (err.statusCode === 412) throw new NoteConflictError();
			if (err.statusCode === 400 || err.statusCode === 422) {
				throw new PropertyRefusedError(serverReason(err.data) ?? apiErrorMessage(err));
			}
		}
		throw err;
	}
}

/** The Go server's `{"error":{"message"}}` (no `code`, so the shared parser skips it). */
export function serverReason(data: Uint8Array): string | null {
	let body: unknown;
	try {
		body = JSON.parse(new TextDecoder().decode(data));
	} catch {
		return null;
	}
	if (typeof body !== 'object' || body === null) return null;
	const nested = 'error' in body ? body.error : undefined;
	const message =
		typeof nested === 'object' && nested !== null && 'message' in nested
			? nested.message
			: 'message' in body
				? body.message
				: undefined;
	return typeof message === 'string' && message ? message : null;
}

/** One scalar as text; anything else as JSON. */
function scalarText(value: unknown): string {
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return JSON.stringify(value) ?? '';
}

/**
 * The note without its leading frontmatter block, for the rendered view.
 * Text without a closed `---` block comes back unchanged.
 */
export function stripFrontmatter(text: string): string {
	const body = text.startsWith('﻿') ? text.slice(1) : text;
	const open = /^---[ \t]*\r?\n/.exec(body);
	if (!open) return text;
	const close = /(^|\r?\n)(---|\.\.\.)[ \t]*(\r?\n|$)/.exec(body.slice(open[0].length));
	if (!close) return text;
	const end = open[0].length + close.index + close[0].length;
	return body.slice(end).replace(/^(\r?\n)+/, '');
}

/** A value as one line of text. */
export function formatValue(value: unknown, type: PropertyType): string {
	if (value === null || value === undefined) return '';
	if (Array.isArray(value)) return value.map((v) => formatValue(v, 'text')).join(', ');
	if (type === 'checkbox' && typeof value === 'boolean') return value ? 'Yes' : 'No';
	if (type === 'datetime' && typeof value === 'string') {
		const d = new Date(value);
		return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
	}
	return scalarText(value);
}

/** What an input should start from for a value. */
export function inputValue(value: unknown, type: PropertyType): string {
	if (value === null || value === undefined) return '';
	if (Array.isArray(value)) return value.map(scalarText).join(', ');
	if (type === 'datetime' && typeof value === 'string') {
		// <input type="datetime-local"> wants local time without a zone.
		const d = new Date(value);
		if (Number.isNaN(d.getTime())) return value;
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}
	return scalarText(value);
}

export type ParsedInput = { ok: true; value: PropertyValue } | { ok: false; error: string };

/** Turns what was typed into the value to send for a type. Empty is null. */
export function parseInput(raw: string | number, type: PropertyType): ParsedInput {
	// A bound <input type="number"> hands back a number, not a string.
	const text = String(raw).trim();
	if (type === 'multiselect') {
		const items = text
			.split(',')
			.map((s) => s.trim().replace(/^#/, ''))
			.filter(Boolean);
		return { ok: true, value: [...new Set(items)] };
	}
	if (text === '') return { ok: true, value: null };
	switch (type) {
		case 'number': {
			const n = Number(text);
			return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, error: 'Enter a number.' };
		}
		case 'checkbox':
			if (/^(true|yes|1)$/i.test(text)) return { ok: true, value: true };
			if (/^(false|no|0)$/i.test(text)) return { ok: true, value: false };
			return { ok: false, error: 'Use yes or no.' };
		case 'date':
			return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))
				? { ok: true, value: text }
				: { ok: false, error: 'Use a date like 2026-12-01.' };
		case 'datetime': {
			const d = new Date(text);
			return Number.isNaN(d.getTime())
				? { ok: false, error: 'Enter a date and time.' }
				: { ok: true, value: d.toISOString().replace(/\.\d{3}Z$/, 'Z') };
		}
		case 'url':
			try {
				const url = new URL(text);
				return url.protocol === 'http:' || url.protocol === 'https:'
					? { ok: true, value: text }
					: { ok: false, error: 'Use an http or https link.' };
			} catch {
				return { ok: false, error: 'Enter a full link, like https://example.com.' };
			}
		default:
			return { ok: true, value: text };
	}
}

/** Property names, as the server sends them (sorted by name). */
export function propertyNames(file: Pick<VaultFile, 'properties'>): string[] {
	return Object.keys(file.properties ?? {});
}

/** A safe href for a url property, or null. */
export function safeHref(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
	} catch {
		return null;
	}
}
