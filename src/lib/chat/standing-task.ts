/**
 * Standing tasks from chat — the web half of Lumina Jobs P3.
 *
 * Mirrors iOS `ChatViewModel.detectJob` / `confirmJob`: every cloud turn is
 * classified in the background (`POST /v1/jobs/detect`), and a recurring
 * request surfaces a card; Confirm creates the scheduled job
 * (`POST /v1/jobs`). Classification never blocks or fails the chat turn.
 */

import type { RequestOptions } from '#lib/api/client.js';
import type { components } from '#lib/types/generated/api.js';
import { scheduleText } from '#lib/chat/cron-text.js';
import type { ChatMessage } from '#lib/chat/types.js';

export type JobProposal = components['schemas']['JobProposalDTO'];
export type JobCreateRequest = components['schemas']['JobCreateRequest'];
export type SkillDTO = components['schemas']['SkillDTO'];

export interface JobsApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

/** The proposal when the text reads as a recurring job and carries enough to
 *  create one; `null` otherwise, including on any error (fails closed). */
export async function detectJob(api: JobsApi, text: string): Promise<JobProposal | null> {
	try {
		const proposal = await api.request<JobProposal>('/v1/jobs/detect', {
			method: 'POST',
			body: { text }
		});
		return isActionable(proposal) ? proposal : null;
	} catch {
		return null;
	}
}

/** `isJob` alone is not enough: without a cron and a spec there is nothing to
 *  schedule, and iOS would drop such a card on Confirm anyway. */
export function isActionable(proposal: JobProposal | null | undefined): proposal is JobProposal {
	return Boolean(proposal?.isJob && proposal.cron?.trim() && proposal.spec?.trim());
}

/** `conversationId` is the chat the job was proposed in; the job links back to it. */
export function jobCreateRequest(
	proposal: JobProposal,
	conversationId?: string | null
): JobCreateRequest {
	const request: JobCreateRequest = {
		title: proposal.title?.trim() || 'Job',
		cron: proposal.cron ?? '',
		spec: proposal.spec ?? ''
	};
	if (proposal.domain) request.domain = proposal.domain;
	if (conversationId) request.conversationId = conversationId;
	return request;
}

export function createJob(
	api: JobsApi,
	proposal: JobProposal,
	conversationId?: string | null
): Promise<SkillDTO> {
	return api.request<SkillDTO>('/v1/jobs', {
		method: 'POST',
		body: jobCreateRequest(proposal, conversationId)
	});
}

function lowerFirst(text: string): string {
	// Keep acronyms and names ("AAPL", "Lisbon") as they are.
	if (/^[A-Z][A-Z0-9]/.test(text)) return text;
	return text.charAt(0).toLowerCase() + text.slice(1);
}

/** A job title as the thing being watched: "Dry spell alert" → "dry spell",
 *  so the sentence does not read "I'll watch dry spell alert". */
export function watchSubject(title: string | null | undefined): string {
	const trimmed = title?.trim() ?? '';
	if (!trimmed) return 'this';
	const subject = trimmed
		.replace(/\s+(?:watch|watcher|alert|alerts|monitor|tracker|check|digest|job)$/i, '')
		.trim();
	return lowerFirst(subject || trimmed);
}

/** "…; alert when 5 consecutive dry days" → "5 consecutive dry days". */
export function triggerClause(spec: string): string | null {
	const match =
		/\b(?:alert|notify|ping|tell|message|warn|remind|let)(?:\s+(?:me|us|you)(?:\s+know)?)?\s+(?:when(?:ever)?|if)\s+(.+)$/i.exec(
			spec
		) ?? /\bwhen(?:ever)?\s+(.+)$/i.exec(spec);
	if (!match) return null;
	const clause = match[1]
		.split(/[.;\n]|,\s*(?:and\s+)?then\b/)[0]
		.trim()
		.replace(/[,:!]+$/, '');
	return clause.length > 0 ? clause : null;
}

/**
 * The agent's reply once the job exists: "Got it — I'll watch X and ping you
 * when Y". Y comes from the spec's own trigger when it has one; otherwise the
 * schedule is the only "when" there is.
 */
export function jobConfirmationText(proposal: JobProposal): string {
	const watch = watchSubject(proposal.title);
	const trigger = proposal.spec ? triggerClause(proposal.spec) : null;
	if (trigger) return `Got it — I'll watch ${watch} and ping you when ${trigger}.`;
	const schedule = scheduleText(proposal.cron, proposal.scheduleHuman);
	return schedule
		? `Got it — I'll watch ${watch} and ping you ${lowerFirst(schedule)}.`
		: `Got it — I'll watch ${watch} and ping you when there's something to see.`;
}

/** `job-<slug>` for the confirmation's caption. The server names job skills
 *  that way; anything else still reads as a standing task. */
export function jobSourceLabel(skill: Pick<SkillDTO, 'name'> | null | undefined): string {
	const name = skill?.name ?? '';
	return name.startsWith('job-') ? name : 'job';
}

/** Hermie's reply once the job exists, captioned "Standing task". It lives
 *  in this tab only: the server has no endpoint to append it to the thread. */
export function jobConfirmationMessage(
	proposal: JobProposal,
	skill: Pick<SkillDTO, 'name'> | null | undefined,
	now: Date = new Date()
): ChatMessage {
	return {
		id: crypto.randomUUID(),
		role: 'assistant',
		content: jobConfirmationText(proposal),
		origin: 'proactive',
		sourceLabel: jobSourceLabel(skill),
		createdAt: now.toISOString()
	};
}
