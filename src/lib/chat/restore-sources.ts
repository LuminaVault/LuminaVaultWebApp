/**
 * Rebuilds the memory chips on a reloaded conversation.
 *
 * Sources used to arrive only on the live stream, so a reload showed every
 * past answer with no evidence. The server keeps `sourceMemoryIDs` on each
 * assistant message; this fetches those memories once each (deduplicated,
 * capped so a long conversation cannot fan out into hundreds of requests)
 * and hands back chips per message. A memory that has since been deleted is
 * simply left out.
 */
import type { QueryHitDTO } from '#lib/chat/types.js';

export interface StoredMessage {
	id: string;
	sourceMemoryIDs?: string[] | null;
}

export interface FetchedMemory {
	id: string;
	content: string;
	createdAt?: string | null;
}

export const MAX_RESTORED_SOURCES = 25;

export async function restoreSources(
	messages: StoredMessage[],
	fetchMemory: (id: string) => Promise<FetchedMemory>,
	cap = MAX_RESTORED_SOURCES
): Promise<Map<string, QueryHitDTO[]>> {
	// Newest answers first, so the cap keeps the ones on screen.
	const wanted: string[] = [];
	for (const message of [...messages].reverse()) {
		for (const id of message.sourceMemoryIDs ?? []) {
			if (wanted.length >= cap) break;
			if (!wanted.includes(id)) wanted.push(id);
		}
	}

	const fetched = new Map<string, QueryHitDTO>();
	const results = await Promise.allSettled(wanted.map((id) => fetchMemory(id)));
	results.forEach((result) => {
		if (result.status !== 'fulfilled') return;
		const memory = result.value;
		fetched.set(memory.id, {
			id: memory.id,
			content: memory.content,
			distance: 0,
			createdAt: memory.createdAt ?? undefined
		});
	});

	const byMessage = new Map<string, QueryHitDTO[]>();
	for (const message of messages) {
		const sources = (message.sourceMemoryIDs ?? [])
			.map((id) => fetched.get(id))
			.filter((source): source is QueryHitDTO => source !== undefined);
		if (sources.length > 0) byMessage.set(message.id, sources);
	}
	return byMessage;
}
