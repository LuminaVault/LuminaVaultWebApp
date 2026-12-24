<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { session } from '#lib/stores/session.svelte.js';
	import { teamsStore } from '#lib/teams/teams.svelte.js';

	let status = $state<'accepting' | 'accepted' | 'error'>('accepting');
	let message = $state('Accepting your invitation…');

	onMount(() => {
		void (async () => {
			try {
				const token = page.params.token;
				if (!token) throw new Error('Invitation token is missing.');
				const team = await session.api.request<{ name: string }>(
					`/v1/team-invitations/${encodeURIComponent(token)}/accept`,
					{ method: 'POST' }
				);
				await teamsStore.load();
				status = 'accepted';
				message = `You joined ${team.name}.`;
			} catch (error) {
				status = 'error';
				message = error instanceof Error ? error.message : 'This invitation is invalid or expired.';
			}
		})();
	});

	setPageTitle(() => 'Team invitation');
</script>

<div class="mx-auto flex w-full max-w-lg flex-col items-center rounded-2xl border p-10 text-center">
	<div
		class="bg-primary/10 text-primary flex size-14 items-center justify-center rounded-full text-2xl"
		aria-hidden="true"
	>
		{status === 'accepted' ? '✓' : status === 'error' ? '!' : '…'}
	</div>

	<p class="text-muted-foreground mt-2" role={status === 'error' ? 'alert' : 'status'}>{message}</p>

	{#if status === 'accepted'}
		<a class="text-primary mt-6 hover:underline" href={resolve('teams')}>Open Team Spaces</a>
	{/if}
</div>
