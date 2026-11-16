/**
 * Backlog E6.3: daily notes and notes from templates.
 *
 * Both live in server-side system Spaces: templates in `templates/`, daily
 * notes in `daily/`. The server renders `{{date}}`, `{{time}}`, `{{title}}`
 * and `{{space}}`, so web and iOS produce the same note.
 */
import type { ApiClient } from '#lib/api/client.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type {
	VaultFile,
	VaultFromTemplateRequest,
	VaultListResponse,
	VaultTemplatesSeed
} from '#lib/parity/types.js';

type Api = Pick<ApiClient, 'request'>;

export const TEMPLATES_SPACE = 'templates';

/** The browser's IANA zone, so "today" is the user's today, not UTC's. */
export function localTimeZone(): string | undefined {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
	} catch {
		return undefined;
	}
}

/** Opens (creating if needed) today's note. */
export function openDailyNote(api: Api, tz = localTimeZone()): Promise<VaultFile> {
	return api.request<VaultFile>(parityEndpoints.vault.daily({ tz }), { method: 'POST' });
}

/**
 * The user's templates. An account that never used templates has none, so the
 * starter set is written once and the list read again.
 */
export async function listTemplates(api: Api): Promise<VaultFile[]> {
	const read = async () =>
		(
			await api.request<VaultListResponse>(
				parityEndpoints.vault.files({ space: TEMPLATES_SPACE, limit: 100 })
			)
		).files.filter((file) => isTemplateFile(file.path));
	const first = await read();
	if (first.length > 0) return sortTemplates(first);
	await api.request<VaultTemplatesSeed>(parityEndpoints.vault.templatesSeed(), { method: 'POST' });
	return sortTemplates(await read());
}

export function createFromTemplate(api: Api, body: VaultFromTemplateRequest): Promise<VaultFile> {
	return api.request<VaultFile>(parityEndpoints.vault.noteFromTemplate(), {
		method: 'POST',
		// Explicit: the Go struct is camelCase (`spaceId`); 'hvJson' would break it.
		bodyEncoding: 'json',
		body: { ...body, tz: body.tz ?? localTimeZone() }
	});
}

/** `templates/meeting.md` → `meeting.md`, the name the server expects. */
export function templateName(path: string): string {
	return path.split('/').pop() ?? path;
}

/** `templates/weekly-review.md` → `Weekly review`. */
export function templateLabel(path: string): string {
	const base = templateName(path).replace(/\.(md|markdown)$/i, '');
	const words = base.replace(/[-_]+/g, ' ').trim();
	return words ? words.charAt(0).toUpperCase() + words.slice(1) : base;
}

function isTemplateFile(path: string): boolean {
	return /\.(md|markdown)$/i.test(path);
}

function sortTemplates(files: VaultFile[]): VaultFile[] {
	return [...files].sort((a, b) => templateLabel(a.path).localeCompare(templateLabel(b.path)));
}
