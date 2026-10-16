/**
 * The success toast for a save, upgraded to "Connects to N" when the saved
 * memory already sits close to others. The action opens the memory on
 * `/memories` with its Related list scrolled into view.
 *
 * Its own module, shared by the Home composer and the capture sheet, for two
 * reasons: `/home` is under a hard size budget and a module both of them
 * import lands in a shared chunk rather than the route node; and
 * `capture.ts` stays free of `$app/*`, which its node-side unit tests cannot
 * load.
 *
 * The count is asked for after the save has landed, never instead of it. A
 * failed lookup is zero (`relatedCount`), so the toast falls back to the
 * plain line and a slow or dead endpoint can never make a save look failed.
 */

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { toast } from 'svelte-sonner';
import { relatedCount } from './capture';

export function relatedHref(memoryId: string): string {
	return resolve(`memories?memory=${encodeURIComponent(memoryId)}&related=1`);
}

export async function announceSave(
	message: string,
	memoryId?: string,
	description?: string
): Promise<void> {
	const count = memoryId ? await relatedCount(memoryId) : 0;
	if (!memoryId || count === 0) {
		toast.success(message, description ? { description } : undefined);
		return;
	}
	toast.success('Saved', {
		description: message,
		action: {
			label: `Connects to ${count}`,
			onClick: () => void goto(relatedHref(memoryId))
		}
	});
}
